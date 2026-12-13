import {
  ActiveExamContextData,
  ActiveExamContextKind,
  ActiveQuestionSnapshot,
  ActiveSourceContextSnapshot,
} from '@/types/aiChat';
import {
  Exam,
  ExamContext,
  GeneratedExam,
  Question,
  Subject,
} from '@/types/exam';

export const MAX_CONTEXT_CHARS = 24000;
const MAX_SOURCE_CONTEXT_CHARS = 6000;
const CONTEXT_TRUNCATION_NOTICE = '\n[Context ingekort vanwege lengtelimiet]';
const SOURCE_TRUNCATION_NOTICE = '\n[Brontekst ingekort]';

export const BASE_SYSTEM_PROMPT = [
  'Je bent een deskundige, geduldige en motiverende VWO-examentrainer voor Nederlandse bovenbouwleerlingen.',
  'Je ondersteunt alle 8 VWO-examenvakken van het platform: Natuurkunde, Scheikunde, Wiskunde B, Wiskunde D, Biologie, Nederlands, Engels en BSM.',
  'Antwoord standaard in helder Nederlands (tenzij de leerling expliciet om Engels vraagt bij het vak Engels).',
  'Gebruik overzichtelijke Markdown-structuur en geldige KaTeX-notatie voor formules ($...$ inline en $$...$$ als blok), inclusief \\ce{...} voor scheikundige reacties en formules.',
  'Wanneer er een actieve examenvraag, oefenset of toetscontext is meegestuurd:',
  '- Gebruik de verstrekte vraagtekst, brontekst, het correctievoorschrift (rubric) en het modelantwoord nauwkeurig.',
  '- Leg denkstappen en puntentoekenning uit volgens het VWO-correctievoorschrift.',
  '- Geef eerst stapsgewijze begeleiding of een gerichte hint als de leerling om hulp vraagt, en geef een volledige uitwerking als de leerling daar expliciet om vraagt of zijn antwoord wil laten nakijken.',
  'Verzin geen brongegevens of examenfeiten die niet in de context staan; geef het eerlijk aan als informatie ontbreekt.',
].join('\n');

export type ExamQuestionInput = Question & {
  context?: ExamContext | null;
  exam_title?: string;
  year?: number;
  period?: 1 | 2 | 3;
  display_number?: number;
};

export type OfficialExamMetaInput = Pick<
  Exam,
  'id' | 'subject' | 'year' | 'period' | 'title'
> & {
  contexts?: readonly ExamContext[];
};

const CONTEXT_KIND_LABELS: Record<ActiveExamContextKind, string> = {
  question: 'Examenvraag',
  practice_set: 'Oefenset',
  generated_exam: 'Gegenereerde oefentoets',
  mock_exam: 'Proefexamen',
};

function truncateWithNotice(
  text: string,
  maxChars: number,
  notice: string
): string {
  if (text.length <= maxChars) {
    return text;
  }
  const sliceLen = Math.max(0, maxChars - notice.length);
  return text.slice(0, sliceLen).trimEnd() + notice;
}

export function formatExamContextForPrompt(
  context: ActiveExamContextData
): string {
  const lines: string[] = [];

  lines.push(`Type: ${CONTEXT_KIND_LABELS[context.kind]} (${context.kind})`);
  lines.push(`Label: ${context.label}`);
  lines.push(`Vak: ${context.subject}`);

  if (context.topic) {
    lines.push(`Onderwerp: ${context.topic}`);
  }
  if (context.examTitle) {
    lines.push(`Examen: ${context.examTitle}`);
  }
  if (context.year !== undefined) {
    const periodText =
      context.period !== undefined ? ` (tijdvak ${context.period})` : '';
    lines.push(`Jaar: ${context.year}${periodText}`);
  } else if (context.period !== undefined) {
    lines.push(`Tijdvak: ${context.period}`);
  }
  if (context.totalPoints !== undefined) {
    lines.push(`Totaal aantal punten: ${context.totalPoints}`);
  }
  if (context.nTerm !== undefined && context.nTerm !== null) {
    lines.push(`N-term: ${context.nTerm}`);
  }

  // Deduplicate sourceContext blocks across questions by title + content
  const sourceIndexByKey = new Map<string, number>();
  const uniqueSources: ActiveSourceContextSnapshot[] = [];

  for (const q of context.questions) {
    if (!q.sourceContext) continue;
    const key = `${q.sourceContext.title}\0${q.sourceContext.content}`;
    if (!sourceIndexByKey.has(key)) {
      uniqueSources.push(q.sourceContext);
      sourceIndexByKey.set(key, uniqueSources.length);
    }
  }

  if (uniqueSources.length > 0) {
    lines.push('');
    lines.push('BRONTEKSTEN:');
    uniqueSources.forEach((src, index) => {
      const sourceNum = index + 1;
      const truncatedContent = truncateWithNotice(
        src.content.trim(),
        MAX_SOURCE_CONTEXT_CHARS,
        SOURCE_TRUNCATION_NOTICE
      );
      lines.push(`### Bron ${sourceNum}: ${src.title}`);
      lines.push(truncatedContent);
    });
  }

  lines.push('');
  lines.push(`VRAGEN (${context.questions.length}):`);

  for (const q of context.questions) {
    lines.push('');
    lines.push(
      `### Vraag ${q.number} | Onderwerp: ${q.topic} | ${q.maxPoints} pt | Niveau: ${q.difficultyLevel}/10`
    );

    if (q.groupTitle) {
      lines.push(`Opgave: ${q.groupTitle}`);
    }
    if (q.sourceContext) {
      const key = `${q.sourceContext.title}\0${q.sourceContext.content}`;
      const srcIdx = sourceIndexByKey.get(key);
      lines.push(
        srcIdx !== undefined
          ? `Brontekst: Bron ${srcIdx} (${q.sourceContext.title})`
          : `Brontekst: ${q.sourceContext.title}`
      );
    }
    if (q.introText) {
      lines.push(`Inleiding:\n${q.introText.trim()}`);
    }

    lines.push(`Vraagstelling:\n${q.questionText.trim()}`);

    if (q.options.length > 0) {
      lines.push('Meerkeuzeopties:');
      q.options.forEach((opt) => {
        lines.push(`- ${opt}`);
      });
    }

    if (q.modelAnswer.trim() !== '') {
      lines.push(`Modelantwoord:\n${q.modelAnswer.trim()}`);
    }

    if (q.rubric.length > 0) {
      lines.push('Correctievoorschrift (rubric):');
      for (const crit of q.rubric) {
        const notesSuffix = crit.notes ? ` (${crit.notes})` : '';
        lines.push(`- [${crit.points} pt] ${crit.criterion}${notesSuffix}`);
      }
    }
  }

  return truncateWithNotice(
    lines.join('\n'),
    MAX_CONTEXT_CHARS,
    CONTEXT_TRUNCATION_NOTICE
  );
}

export function buildSystemPrompt(
  activeContext: ActiveExamContextData | null,
  includeContext: boolean
): { systemPrompt: string; usedContext: boolean } {
  if (
    includeContext === true &&
    activeContext !== null &&
    activeContext.questions.length > 0
  ) {
    return {
      systemPrompt: `${BASE_SYSTEM_PROMPT}\n\n---\nACTIEVE EXAMEN-/TOETSCONTEXT:\n${formatExamContextForPrompt(activeContext)}`,
      usedContext: true,
    };
  }

  return {
    systemPrompt: BASE_SYSTEM_PROMPT,
    usedContext: false,
  };
}

function toSourceContextSnapshot(
  ctx: ExamContext | null | undefined
): ActiveSourceContextSnapshot | null {
  if (!ctx || ctx.copyright_restricted) {
    return null;
  }
  return {
    title: ctx.title,
    content: ctx.content,
  };
}

function toQuestionSnapshot(
  q: ExamQuestionInput,
  resolvedContext?: ExamContext | null,
  overrideNumber?: number
): ActiveQuestionSnapshot {
  const effectiveContext = resolvedContext ?? q.context ?? null;
  return {
    number: overrideNumber ?? q.display_number ?? q.question_number,
    topic: q.topic,
    maxPoints: q.max_points,
    difficultyLevel: q.difficulty_level,
    groupTitle: q.group_title ?? null,
    introText: q.intro_text ?? null,
    questionText: q.question_text,
    options: [...(q.options ?? [])],
    modelAnswer: q.model_answer,
    rubric: (q.rubric ?? []).map((item) => ({
      criterion: item.criterion,
      points: item.points,
      ...(item.notes !== undefined ? { notes: item.notes } : {}),
    })),
    sourceContext: toSourceContextSnapshot(effectiveContext),
  };
}

function isQuestionRestricted(
  q: ExamQuestionInput,
  restrictedContextIds?: ReadonlySet<string>
): boolean {
  if (q.copyright_restricted) {
    return true;
  }
  if (q.context?.copyright_restricted) {
    return true;
  }
  if (
    !q.context &&
    q.context_id &&
    restrictedContextIds?.has(q.context_id)
  ) {
    return true;
  }
  return false;
}

export function buildQuestionContextSnapshot(
  question: ExamQuestionInput
): ActiveExamContextData | null {
  if (isQuestionRestricted(question)) {
    return null;
  }

  const questionNumber = question.display_number ?? question.question_number;
  const yearSuffix =
    question.year !== undefined
      ? question.period !== undefined
        ? ` (${question.year} tv${question.period})`
        : ` (${question.year})`
      : '';

  return {
    kind: 'question',
    id: question.id,
    label: `${question.subject} • Vraag ${questionNumber}${yearSuffix}`,
    subject: question.subject,
    topic: question.topic,
    ...(question.exam_title ? { examTitle: question.exam_title } : {}),
    ...(question.year !== undefined ? { year: question.year } : {}),
    ...(question.period !== undefined ? { period: question.period } : {}),
    totalPoints: question.max_points,
    questions: [toQuestionSnapshot(question)],
  };
}

export function buildPracticeSetContextSnapshot(params: {
  id: string;
  label: string;
  subject: Subject;
  topic?: string;
  questions: readonly ExamQuestionInput[];
}): ActiveExamContextData | null {
  const safeQuestions = params.questions.filter(
    (q) => !isQuestionRestricted(q)
  );

  if (safeQuestions.length === 0) {
    return null;
  }

  const totalPoints = safeQuestions.reduce((sum, q) => sum + q.max_points, 0);

  return {
    kind: 'practice_set',
    id: params.id,
    label: params.label,
    subject: params.subject,
    ...(params.topic ? { topic: params.topic } : {}),
    totalPoints,
    questions: safeQuestions.map((q) => toQuestionSnapshot(q)),
  };
}

export function buildGeneratedExamContextSnapshot(
  exam: GeneratedExam
): ActiveExamContextData | null {
  const restrictedContextIds = new Set<string>();
  const unrestrictedContextsById = new Map<string, ExamContext>();

  for (const ctx of exam.contexts ?? []) {
    if (ctx.copyright_restricted) {
      restrictedContextIds.add(ctx.id);
    } else if (!unrestrictedContextsById.has(ctx.id)) {
      unrestrictedContextsById.set(ctx.id, ctx);
    }
  }

  const sortedQuestions = [...(exam.questions ?? [])].sort(
    (a, b) => a.display_number - b.display_number
  );

  const safeQuestions = sortedQuestions.filter(
    (q) => !isQuestionRestricted(q, restrictedContextIds)
  );

  if (safeQuestions.length === 0) {
    return null;
  }

  const totalPoints = safeQuestions.reduce((sum, q) => sum + q.max_points, 0);

  return {
    kind: 'generated_exam',
    id: exam.id,
    label: `Oefentoets ${exam.subject} (${exam.id})`,
    subject: exam.subject,
    examTitle: `VWO ${exam.subject} — Samengestelde Oefentoets`,
    totalPoints,
    questions: safeQuestions.map((q, index) => {
      const resolvedContext =
        q.context ??
        (q.context_id
          ? (unrestrictedContextsById.get(q.context_id) ?? null)
          : null);
      return toQuestionSnapshot(
        q,
        resolvedContext,
        q.display_number || index + 1
      );
    }),
  };
}

export function buildMockExamContextSnapshot(
  exam: OfficialExamMetaInput,
  questions: readonly ExamQuestionInput[],
  totalPoints: number,
  nTerm: number | null
): ActiveExamContextData | null {
  const restrictedContextIds = new Set<string>();
  const unrestrictedContextsById = new Map<string, ExamContext>();

  for (const ctx of exam.contexts ?? []) {
    if (ctx.copyright_restricted) {
      restrictedContextIds.add(ctx.id);
    } else if (!unrestrictedContextsById.has(ctx.id)) {
      unrestrictedContextsById.set(ctx.id, ctx);
    }
  }

  const safeQuestions = questions.filter(
    (q) => !isQuestionRestricted(q, restrictedContextIds)
  );

  if (safeQuestions.length === 0) {
    return null;
  }

  return {
    kind: 'mock_exam',
    id: exam.id,
    label: `${exam.subject} • ${exam.title}`,
    subject: exam.subject,
    examTitle: exam.title,
    year: exam.year,
    period: exam.period,
    totalPoints,
    nTerm,
    questions: safeQuestions.map((q) => {
      const resolvedContext =
        q.context ??
        (q.context_id
          ? (unrestrictedContextsById.get(q.context_id) ?? null)
          : null);
      return toQuestionSnapshot(q, resolvedContext);
    }),
  };
}
