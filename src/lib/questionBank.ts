import {
  calculatePassingScores,
  calculateRecommendedDuration,
} from '@/lib/cvte';
import {
  EnrichedQuestion,
  Exam,
  ExamContext,
  ExamGeneratorConfig,
  GeneratedExam,
  GeneratedQuestion,
  Question,
  QuestionSortOrder,
  SUBJECT_TOPICS,
  Subject,
} from '@/types/exam';

export type { QuestionSortOrder };

export class InsufficientQuestionsError extends Error {
  constructor(message = 'Er zijn onvoldoende vragen beschikbaar voor de gekozen filters.') {
    super(message);
    this.name = 'InsufficientQuestionsError';
  }
}

export function compareExamsCanonical(a: Exam, b: Exam): number {
  return (
    b.year - a.year ||
    a.period - b.period ||
    a.subject.localeCompare(b.subject, 'nl')
  );
}

export interface TopicStats {
  count: number;
  minYear: number | null;
  maxYear: number | null;
}

export function getTopicStatsForSubject(
  exams: readonly Exam[],
  subject: Subject
): Map<string, TopicStats> {
  const stats = new Map<string, TopicStats>();
  for (const topic of SUBJECT_TOPICS[subject]) {
    stats.set(topic, { count: 0, minYear: null, maxYear: null });
  }
  for (const exam of exams) {
    if (exam.subject !== subject) continue;
    for (const q of exam.questions) {
      if (q.subject !== subject || isQuestionExcluded(q, exam)) continue;
      const entry = stats.get(q.topic) ?? { count: 0, minYear: null, maxYear: null };
      entry.count += 1;
      entry.minYear = entry.minYear === null ? exam.year : Math.min(entry.minYear, exam.year);
      entry.maxYear = entry.maxYear === null ? exam.year : Math.max(entry.maxYear, exam.year);
      stats.set(q.topic, entry);
    }
  }
  return stats;
}

export function formatTopicOptionLabel(topic: string, stats?: TopicStats): string {
  if (!stats || stats.count === 0) {
    return `${topic} (0 vragen)`;
  }
  const countLabel = stats.count === 1 ? '1 vraag' : `${stats.count} vragen`;
  if (stats.minYear !== null && stats.maxYear !== null) {
    const yearSpan =
      stats.minYear === stats.maxYear
        ? `${stats.minYear}`
        : `${stats.minYear}–${stats.maxYear}`;
    return `${topic} (${countLabel} • ${yearSpan})`;
  }
  return `${topic} (${countLabel})`;
}

export const ACTION_QUICK_TAGS: readonly string[] = [
  'Lijnen tekenen',
  'Tekenen & Construeren',
  'Uitwerkbijlage',
  'Grafiek tekenen',
  'Grafiek aflezen',
  'Vectoren & Krachten tekenen',
  'Structuurformule tekenen',
  'Reactievergelijking',
  'Berekenen',
  'Bewijzen & Afleiden',
  'Verklaren & Uitleggen',
  'Tabel invullen',
  'Meerkeuzevraag',
  'Citeervraag',
] as const;

const SEARCH_TOKEN_EXPANSIONS: Readonly<Record<string, readonly string[]>> = {
  lein: ['lijnen tekenen', 'lijn', 'raaklijn', 'hulplijn', 'lichtstraal', 'vector', 'pijl'],
  leinen: ['lijnen tekenen', 'lijn', 'raaklijn', 'hulplijn', 'lichtstraal', 'vector', 'pijl'],
  lijn: ['lijnen tekenen', 'lijn', 'raaklijn', 'hulplijn', 'lichtstraal', 'symmetrielijn', 'hoogtelijn', 'veldlijn'],
  lijnen: ['lijnen tekenen', 'lijn', 'raaklijn', 'hulplijn', 'lichtstraal', 'symmetrielijn', 'hoogtelijn', 'veldlijn'],
  teken: ['tekenen & construeren', 'lijnen tekenen', 'grafiek tekenen', 'structuurformule tekenen', 'teken', 'construeer', 'schets'],
  tekenen: ['tekenen & construeren', 'lijnen tekenen', 'grafiek tekenen', 'structuurformule tekenen', 'teken', 'construeer', 'schets'],
  schets: ['tekenen & construeren', 'grafiek tekenen', 'schets'],
  schetsen: ['tekenen & construeren', 'grafiek tekenen', 'schets'],
  construeren: ['tekenen & construeren', 'lijnen tekenen', 'vectoren & krachten tekenen', 'construeer', 'constructie'],
  constructie: ['tekenen & construeren', 'lijnen tekenen', 'vectoren & krachten tekenen', 'construeer', 'constructie'],
  uitwerk: ['uitwerkbijlage'],
  bijlage: ['uitwerkbijlage'],
  uitwerkbijlage: ['uitwerkbijlage'],
  grafiek: ['grafiek tekenen', 'grafiek aflezen', 'grafiek', 'diagram'],
  grafieken: ['grafiek tekenen', 'grafiek aflezen', 'grafiek', 'diagram'],
  diagram: ['grafiek tekenen', 'grafiek aflezen', 'diagram', 'grafiek'],
  pijl: ['vectoren & krachten tekenen', 'lijnen tekenen', 'pijl', 'vector'],
  pijlen: ['vectoren & krachten tekenen', 'lijnen tekenen', 'pijl', 'vector'],
  vector: ['vectoren & krachten tekenen', 'vector', 'kracht'],
  vectoren: ['vectoren & krachten tekenen', 'vector', 'kracht'],
  bewijs: ['bewijzen & afleiden', 'bewijs', 'leid af', 'toon aan'],
  bewijzen: ['bewijzen & afleiden', 'bewijs', 'leid af', 'toon aan'],
  afleiden: ['bewijzen & afleiden', 'leid af', 'afleiden'],
  uitleg: ['verklaren & uitleggen', 'verklaar', 'leg uit', 'beredeneer'],
  uitleggen: ['verklaren & uitleggen', 'verklaar', 'leg uit', 'beredeneer'],
  verklaren: ['verklaren & uitleggen', 'verklaar', 'leg uit', 'beredeneer'],
  waarom: ['verklaren & uitleggen', 'waarom', 'verklaar'],
  rekenen: ['berekenen', 'bereken'],
  bereken: ['berekenen', 'bereken'],
  berekenen: ['berekenen', 'bereken'],
  structuur: ['structuurformule tekenen', 'structuurformule', 'lewis'],
  structuurformule: ['structuurformule tekenen', 'structuurformule'],
  reactie: ['reactievergelijking', 'halfreactie', 'reactie'],
  vergelijking: ['reactievergelijking', 'vergelijking'],
  meerkeuze: ['meerkeuzevraag'],
  mc: ['meerkeuzevraag'],
  citeer: ['citeervraag', 'citeer', 'quote'],
  citeren: ['citeervraag', 'citeer', 'quote'],
};

/**
 * Context-aware, multi-word, and Dutch synonym/typo-tolerant search matcher
 * over a question, its action/concept tags, its linked ExamContext, and its rubric.
 */
export function matchesQuestionSearch(
  enriched: EnrichedQuestion,
  rawQuery: string
): boolean {
  const normalized = rawQuery.trim().toLowerCase();
  if (!normalized) return true;

  const rubricText = enriched.rubric
    .map((r) => `${r.criterion} ${r.notes ?? ''}`)
    .join(' ');

  const haystack = [
    enriched.question_text,
    enriched.topic,
    enriched.subject,
    enriched.subtopics.join(' '),
    enriched.group_title ?? '',
    enriched.intro_text ?? '',
    enriched.exam_title,
    enriched.context?.title ?? '',
    enriched.context?.content ?? '',
    rubricText,
    enriched.worksheet_image ? 'uitwerkbijlage tekenen' : '',
    enriched.is_multiple_choice ? 'meerkeuzevraag' : '',
  ]
    .join(' ')
    .toLowerCase();

  if (haystack.includes(normalized)) {
    return true;
  }

  const tokens = normalized.split(/\s+/).filter((t) => t.length > 0);
  if (tokens.length === 0) return true;

  return tokens.every((token) => {
    if (haystack.includes(token)) {
      return true;
    }
    const variants = SEARCH_TOKEN_EXPANSIONS[token];
    if (variants) {
      return variants.some((v) => haystack.includes(v));
    }
    return false;
  });
}

export function getTagCounts(
  exams: readonly Exam[],
  filter: Omit<QuestionFilter, 'tag'> = {}
): Map<string, number> {
  const base = filterQuestions(exams, { ...filter, tag: 'ALL' });
  const counts = new Map<string, number>();
  for (const q of base) {
    for (const tag of q.subtopics) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return counts;
}

export interface QuestionFilter {
  subject?: Subject | 'ALL';
  topic?: string | 'ALL';
  tag?: string | 'ALL';
  minDifficulty?: number;
  maxDifficulty?: number;
  searchQuery?: string;
  sortBy?: QuestionSortOrder;
  onlyCompleted?: boolean;
  completedIds?: ReadonlySet<string> | readonly string[];
}

export interface QuestionBankRepository {
  getAllExams(options?: { includeCopyrightRestricted?: boolean }): Promise<Exam[]>;
  getExamById(
    examId: string,
    options?: { includeCopyrightRestricted?: boolean }
  ): Promise<Exam | null>;
  getQuestions(filter?: QuestionFilter): Promise<EnrichedQuestion[]>;
  generateExam(
    config: ExamGeneratorConfig,
    completedIds?: ReadonlySet<string> | readonly string[]
  ): Promise<GeneratedExam>;
}

const SUBJECT_CODE_MAP: Record<Subject, string> = {
  Natuurkunde: 'NA',
  Scheikunde: 'SK',
  'Wiskunde A': 'WA',
  'Wiskunde B': 'WB',
  'Wiskunde C': 'WC',
  'Wiskunde D': 'WD',
  Biologie: 'BI',
  Economie: 'EC',
  Bedrijfseconomie: 'BE',
  Geschiedenis: 'GS',
  Aardrijkskunde: 'AK',
  Maatschappijwetenschappen: 'MW',
  Filosofie: 'FI',
  Nederlands: 'NL',
  Engels: 'EN',
  Duits: 'DU',
  Frans: 'FA',
  BSM: 'BS',
};

function toCompletedSet(
  completedIds?: ReadonlySet<string> | readonly string[]
): Set<string> {
  if (!completedIds) return new Set();
  if (completedIds instanceof Set) return new Set(completedIds);
  return new Set(completedIds);
}

/**
 * Returns true when a question itself or its referenced ExamContext is copyright-restricted.
 */
export function isQuestionExcluded(q: Question, exam: Exam): boolean {
  if (q.copyright_restricted) {
    return true;
  }
  if (q.context_id) {
    const ctx = exam.contexts.find((c) => c.id === q.context_id);
    if (ctx?.copyright_restricted) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves exam metadata and linked ExamContext onto a Question.
 */
export function enrichQuestion(q: Question, exam: Exam): EnrichedQuestion {
  const context = q.context_id
    ? exam.contexts.find((c) => c.id === q.context_id) ?? null
    : null;
  return {
    ...q,
    exam_title: exam.title,
    year: exam.year,
    period: exam.period,
    is_official_cse: exam.is_official_cse,
    exam_n_term: exam.n_term,
    context,
  };
}

function sanitizeExamForFrontend(exam: Exam): Exam {
  const safeContexts = exam.contexts.filter((c) => !c.copyright_restricted);
  const safeQuestions = exam.questions.filter((q) => !isQuestionExcluded(q, exam));
  return {
    ...exam,
    contexts: safeContexts,
    questions: safeQuestions,
  };
}

/**
 * Pure filter & sort over Exam[] while strictly excluding copyright-restricted items.
 */
export function filterQuestions(
  exams: readonly Exam[],
  filter: QuestionFilter = {}
): EnrichedQuestion[] {
  const completedSet = toCompletedSet(filter.completedIds);
  const search = filter.searchQuery?.trim().toLowerCase() ?? '';
  const minDiff = filter.minDifficulty ?? 1;
  const maxDiff = filter.maxDifficulty ?? 10;

  const results: EnrichedQuestion[] = [];

  for (const exam of exams) {
    if (filter.subject && filter.subject !== 'ALL' && exam.subject !== filter.subject) {
      continue;
    }

    for (const q of exam.questions) {
      if (isQuestionExcluded(q, exam)) {
        continue;
      }
      if (filter.subject && filter.subject !== 'ALL' && q.subject !== filter.subject) {
        continue;
      }
      if (filter.topic && filter.topic !== 'ALL' && q.topic !== filter.topic) {
        continue;
      }
      if (filter.tag && filter.tag !== 'ALL') {
        const tagLower = filter.tag.toLowerCase();
        const hasTag = q.subtopics.some((t) => t.toLowerCase() === tagLower);
        if (!hasTag) {
          continue;
        }
      }
      if (q.difficulty_level < minDiff || q.difficulty_level > maxDiff) {
        continue;
      }
      if (filter.onlyCompleted && !completedSet.has(q.id)) {
        continue;
      }

      const enriched = enrichQuestion(q, exam);

      if (search.length > 0 && !matchesQuestionSearch(enriched, search)) {
        continue;
      }

      results.push(enriched);
    }
  }

  const sortBy = filter.sortBy ?? 'year_desc';
  results.sort((a, b) => {
    switch (sortBy) {
      case 'difficulty_asc':
        return (
          a.difficulty_level - b.difficulty_level ||
          b.year - a.year ||
          a.question_number - b.question_number
        );
      case 'difficulty_desc':
        return (
          b.difficulty_level - a.difficulty_level ||
          b.year - a.year ||
          a.question_number - b.question_number
        );
      case 'year_asc':
        return (
          a.year - b.year ||
          a.period - b.period ||
          a.question_number - b.question_number
        );
      case 'year_desc':
      default:
        return (
          b.year - a.year ||
          a.period - b.period ||
          a.question_number - b.question_number
        );
    }
  });

  return results;
}

function hashStringToUint32(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRng(seed?: string | number | null): () => number {
  if (seed === null || seed === undefined || seed === '') {
    return () => Math.random();
  }
  let state =
    typeof seed === 'number' && Number.isFinite(seed)
      ? (Math.floor(seed) >>> 0) || 1
      : hashStringToUint32(String(seed)) || 1;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function generateExamId(subject: Subject, rng: () => number): string {
  const code = SUBJECT_CODE_MAP[subject] ?? 'VW';
  const yearShort = String(new Date().getFullYear()).slice(-2);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(rng() * chars.length)];
  }
  return `${code}${yearShort}-${suffix}`;
}

/**
 * Generates a unique practice exam from Exam[] according to ExamGeneratorConfig.
 */
export function generateExam(
  exams: readonly Exam[],
  config: ExamGeneratorConfig,
  completedIds?: ReadonlySet<string> | readonly string[]
): GeneratedExam {
  const [rawMin, rawMax] = config.difficulty_range;
  const minDiff = Math.max(1, Math.min(rawMin, rawMax));
  const maxDiff = Math.min(10, Math.max(rawMin, rawMax));
  const completedSet = toCompletedSet(completedIds);
  const subjectTopics = SUBJECT_TOPICS[config.subject];

  const sortOrder: QuestionSortOrder =
    config.mode === 'topic_practice'
      ? (config.sort_order ?? 'year_desc')
      : (config.sort_order ?? 'year_desc');

  const pool = filterQuestions(exams, {
    subject: config.subject,
    minDifficulty: minDiff,
    maxDifficulty: maxDiff,
    sortBy: sortOrder,
  }).filter((q) => {
    if (config.exclude_completed && completedSet.has(q.id)) {
      return false;
    }
    if (config.mode === 'custom') {
      return config.topics.length > 0 && config.topics.includes(q.topic);
    }
    if (config.mode === 'topic_practice') {
      return config.topics.length === 0 || config.topics.includes(q.topic);
    }
    return true;
  });

  if (pool.length === 0) {
    throw new InsufficientQuestionsError(
      `Geen vragen gevonden voor ${config.subject} met de gekozen filters.`
    );
  }

  const rng = createRng(config.seed);

  let arranged: EnrichedQuestion[];

  if (config.mode === 'topic_practice') {
    // Uncapped, deterministic year-sorted practice without shuffling or context regrouping
    arranged = [...pool];
  } else {
    const hasExplicitCount =
      config.target_question_count !== null && config.target_question_count !== undefined;
    const targetPoints =
      config.target_points !== null &&
      config.target_points !== undefined &&
      config.target_points > 0
        ? config.target_points
        : null;

    const maxCount = hasExplicitCount
      ? Math.min(40, Math.max(1, Math.round(config.target_question_count as number)))
      : targetPoints !== null
        ? 40
        : 10;

    let orderedCandidates: EnrichedQuestion[];

    if (config.mode === 'balanced') {
      const buckets = new Map<string, EnrichedQuestion[]>();
      for (const topic of subjectTopics) {
        buckets.set(topic, []);
      }
      for (const q of pool) {
        const existing = buckets.get(q.topic);
        if (existing) {
          existing.push(q);
        } else {
          buckets.set(q.topic, [q]);
        }
      }

      const topicOrder = shuffleWithRng(Array.from(buckets.keys()), rng);
      for (const key of topicOrder) {
        buckets.set(key, shuffleWithRng(buckets.get(key) ?? [], rng));
      }

      orderedCandidates = [];
      let addedInPass = true;
      while (addedInPass) {
        addedInPass = false;
        for (const topic of topicOrder) {
          const list = buckets.get(topic);
          if (list && list.length > 0) {
            const item = list.shift();
            if (item) {
              orderedCandidates.push(item);
              addedInPass = true;
            }
          }
        }
      }
    } else {
      orderedCandidates = shuffleWithRng(pool, rng);
    }

    const selected: EnrichedQuestion[] = [];
    let runningPoints = 0;

    for (const candidate of orderedCandidates) {
      if (selected.length >= maxCount) {
        break;
      }
      if (targetPoints !== null) {
        if (selected.length === 0) {
          selected.push(candidate);
          runningPoints += candidate.max_points;
        } else if (runningPoints + candidate.max_points <= targetPoints) {
          selected.push(candidate);
          runningPoints += candidate.max_points;
        }
      } else {
        selected.push(candidate);
        runningPoints += candidate.max_points;
      }
    }

    // Group questions sharing the same context together while keeping relative selection order
    const contextOrder: string[] = [];
    const contextGroups = new Map<string, EnrichedQuestion[]>();
    const standalone: EnrichedQuestion[] = [];

    for (const q of selected) {
      if (q.context_id) {
        const key = `${q.exam_id}::${q.context_id}`;
        if (!contextGroups.has(key)) {
          contextGroups.set(key, []);
          contextOrder.push(key);
        }
        contextGroups.get(key)!.push(q);
      } else {
        standalone.push(q);
      }
    }

    arranged = [];
    for (const key of contextOrder) {
      const group = contextGroups.get(key) ?? [];
      group.sort((a, b) => a.question_number - b.question_number);
      arranged.push(...group);
    }
    arranged.push(...standalone);
  }

  const examsByContextId = new Map<string, Set<string>>();
  for (const q of arranged) {
    const rawCtxId =
      q.context && !q.context.copyright_restricted ? q.context.id : q.context_id;
    if (rawCtxId) {
      const examSet = examsByContextId.get(rawCtxId) ?? new Set<string>();
      examSet.add(q.exam_id);
      examsByContextId.set(rawCtxId, examSet);
    }
  }
  const collidingContextIds = new Set<string>();
  for (const [ctxId, examSet] of examsByContextId.entries()) {
    if (examSet.size > 1) {
      collidingContextIds.add(ctxId);
    }
  }

  const contextMap = new Map<string, ExamContext>();
  const numberedQuestions: GeneratedQuestion[] = arranged.map((q, index) => {
    const rawCtxId =
      q.context && !q.context.copyright_restricted ? q.context.id : q.context_id;
    const shouldDisambiguate = Boolean(rawCtxId && collidingContextIds.has(rawCtxId));
    const resolvedCtxId =
      rawCtxId && shouldDisambiguate && !rawCtxId.startsWith(`${q.exam_id}::`)
        ? `${q.exam_id}::${rawCtxId}`
        : (rawCtxId ?? null);

    let resolvedContext: ExamContext | null = q.context;
    if (q.context && !q.context.copyright_restricted) {
      resolvedContext =
        resolvedCtxId && resolvedCtxId !== q.context.id
          ? { ...q.context, id: resolvedCtxId }
          : q.context;
      if (!contextMap.has(resolvedContext.id)) {
        contextMap.set(resolvedContext.id, resolvedContext);
      }
    }

    return {
      ...q,
      context_id: resolvedCtxId,
      context: resolvedContext,
      display_number: index + 1,
    };
  });

  const totalPoints = numberedQuestions.reduce((acc, q) => acc + q.max_points, 0);
  const avgDiff =
    Math.round(
      (numberedQuestions.reduce((acc, q) => acc + q.difficulty_level, 0) /
        numberedQuestions.length) *
        10
    ) / 10;

  const normalizedConfig: ExamGeneratorConfig = {
    ...config,
    topics:
      config.mode === 'balanced'
        ? [...subjectTopics]
        : config.mode === 'topic_practice' && config.topics.length === 0
          ? [...subjectTopics]
          : [...config.topics],
    difficulty_range: [minDiff, maxDiff],
    target_question_count:
      config.mode === 'topic_practice'
        ? numberedQuestions.length
        : (config.target_question_count ?? 10),
    ...(config.mode === 'topic_practice' ? { sort_order: sortOrder } : {}),
  };

  return {
    id: generateExamId(config.subject, rng),
    subject: config.subject,
    created_at: new Date().toISOString(),
    config: normalizedConfig,
    questions: numberedQuestions,
    contexts: Array.from(contextMap.values()),
    total_points: totalPoints,
    average_difficulty: avgDiff,
    recommended_duration_minutes: calculateRecommendedDuration(
      config.subject,
      totalPoints
    ),
    passing_scores: calculatePassingScores(totalPoints),
  };
}

/**
 * Creates a QuestionBankRepository backed by an in-memory Exam[] array.
 */
export function createQuestionBank(exams: readonly Exam[]): QuestionBankRepository {
  const sortedExams = [...exams].sort(compareExamsCanonical);
  return {
    async getAllExams(options = {}) {
      const includeRestricted = options.includeCopyrightRestricted ?? false;
      if (includeRestricted) {
        return [...sortedExams];
      }
      return sortedExams.map(sanitizeExamForFrontend);
    },

    async getExamById(examId: string, options = {}) {
      const found = sortedExams.find((e) => e.id === examId);
      if (!found) return null;
      if (options.includeCopyrightRestricted) {
        return found;
      }
      return sanitizeExamForFrontend(found);
    },

    async getQuestions(filter: QuestionFilter = {}) {
      return filterQuestions(sortedExams, filter);
    },

    async generateExam(
      config: ExamGeneratorConfig,
      completedIds?: ReadonlySet<string> | readonly string[]
    ) {
      return generateExam(sortedExams, config, completedIds);
    },
  };
}
