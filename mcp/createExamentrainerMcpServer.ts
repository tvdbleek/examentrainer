import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { calculateCvteGrade, formatDutchGrade } from '../src/lib/cvte';
import {
  InsufficientQuestionsError,
  generateExam,
  getTopicStatsForSubject,
  isQuestionExcluded,
} from '../src/lib/questionBank';
import { loadExamsFromDirectory } from '../src/lib/questionBankServer';
import {
  Exam,
  ExamGeneratorConfig,
  SUBJECTS,
  SUBJECT_TOPICS,
  Subject,
} from '../src/types/exam';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_EXAMS_DIR = path.join(REPO_ROOT, 'data', 'exams');

const SubjectEnum = z.enum([
  'Natuurkunde',
  'Scheikunde',
  'Wiskunde B',
  'Wiskunde D',
  'Biologie',
  'Nederlands',
  'Engels',
  'BSM',
]);

export interface ExamentrainerMcpOptions {
  examsDir?: string;
}

function findQuestionById(exams: readonly Exam[], questionId: string) {
  for (const exam of exams) {
    for (const q of exam.questions) {
      if (q.id === questionId) {
        if (isQuestionExcluded(q, exam)) {
          return { excluded: true as const, exam, question: q, context: null };
        }
        const context = q.context_id
          ? exam.contexts.find((c) => c.id === q.context_id) ?? null
          : null;
        return { excluded: false as const, exam, question: q, context };
      }
    }
  }
  return null;
}

export function createExamentrainerMcpServer(
  options: ExamentrainerMcpOptions = {}
): McpServer {
  const examsDir = options.examsDir ?? DEFAULT_EXAMS_DIR;
  let cachedExams: Exam[] | null = null;

  const getExams = (): Exam[] => {
    if (!cachedExams) {
      cachedExams = loadExamsFromDirectory(examsDir);
    }
    return cachedExams;
  };

  const server = new McpServer({
    name: 'vwo-examentrainer',
    version: '1.0.0',
  });

  // 1. list_subjects_and_topics
  server.tool(
    'list_subjects_and_topics',
    'Geef een overzicht van alle 8 VWO-vakken, officiële syllabus-onderwerpen, beschikbare examenjaren en aantallen oefenvragen.',
    {
      subject: SubjectEnum.optional().describe(
        'Optioneel: filter op één specifiek VWO-vak'
      ),
    },
    async ({ subject }) => {
      const exams = getExams();
      const targetSubjects: readonly Subject[] = subject ? [subject] : SUBJECTS;

      const summary = targetSubjects.map((subj) => {
        const subjectExams = exams.filter((e) => e.subject === subj);
        const years = Array.from(new Set(subjectExams.map((e) => e.year))).sort(
          (a, b) => b - a
        );
        const topicStats = getTopicStatsForSubject(exams, subj);
        const topics = SUBJECT_TOPICS[subj].map((topic) => {
          const stat = topicStats.get(topic);
          return {
            topic,
            question_count: stat?.count ?? 0,
            min_year: stat?.minYear ?? null,
            max_year: stat?.maxYear ?? null,
          };
        });
        const totalQuestions = topics.reduce(
          (acc, t) => acc + t.question_count,
          0
        );
        return {
          subject: subj,
          exam_count: subjectExams.length,
          years,
          total_questions: totalQuestions,
          topics,
        };
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_exams_loaded: exams.length,
                subjects: summary,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // 2. list_exams
  server.tool(
    'list_exams',
    'Toon beschikbare officiële VWO-examens, gesorteerd op jaar (nieuwste eerst) en tijdvak.',
    {
      subject: SubjectEnum.optional().describe('Filter op VWO-vak'),
      year: z.number().int().min(2000).max(2030).optional().describe('Filter op examenjaar'),
      period: z
        .number()
        .int()
        .min(1)
        .max(3)
        .optional()
        .describe('Filter op tijdvak (1, 2 of 3)'),
    },
    async ({ subject, year, period }) => {
      const exams = getExams().filter((exam) => {
        if (subject && exam.subject !== subject) return false;
        if (year !== undefined && exam.year !== year) return false;
        if (period !== undefined && exam.period !== period) return false;
        return true;
      });

      const payload = exams.map((exam) => {
        const usableQuestions = exam.questions.filter(
          (q) => !isQuestionExcluded(q, exam)
        );
        return {
          exam_id: exam.id,
          title: exam.title,
          subject: exam.subject,
          year: exam.year,
          period: exam.period,
          duration_minutes: exam.duration_minutes,
          max_points: exam.max_points,
          n_term: exam.n_term ?? null,
          question_count: usableQuestions.length,
        };
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              { count: payload.length, exams: payload },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // 3. search_questions
  server.tool(
    'search_questions',
    'Zoek en filter VWO-examenvragen over alle beschikbare jaren op vak, onderwerp, moeilijkheidsgraad (1-10), jaar of zoekterm. Auteursrechtelijk beperkte vragen worden automatisch uitgesloten.',
    {
      subject: SubjectEnum.optional().describe('Filter op VWO-vak'),
      topic: z.string().optional().describe('Filter op syllabus-onderwerp'),
      year: z.number().int().min(2000).max(2030).optional().describe('Filter op examenjaar'),
      min_difficulty: z
        .number()
        .int()
        .min(1)
        .max(10)
        .optional()
        .describe('Minimale moeilijkheidsgraad (1-10)'),
      max_difficulty: z
        .number()
        .int()
        .min(1)
        .max(10)
        .optional()
        .describe('Maximale moeilijkheidsgraad (1-10)'),
      query: z.string().optional().describe('Vrije zoekterm in vraag, opgave of brontekst'),
      sort_by: z
        .enum(['year_desc', 'year_asc', 'difficulty_asc', 'difficulty_desc'])
        .optional()
        .default('year_desc'),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .default(10)
        .describe('Maximum aantal resultaten (standaard 10, max 50)'),
    },
    async ({
      subject,
      topic,
      year,
      min_difficulty,
      max_difficulty,
      query,
      sort_by,
      limit,
    }) => {
      const exams = getExams();
      const qLower = query?.trim().toLowerCase() ?? '';
      const topicLower = topic?.trim().toLowerCase() ?? '';

      interface SearchRow {
        question_id: string;
        exam_id: string;
        subject: Subject;
        year: number;
        period: number;
        question_number: number;
        topic: string;
        difficulty_level: number;
        difficulty_category: string;
        max_points: number;
        group_title: string | null;
        question_preview: string;
        has_worksheet: boolean;
      }

      const matches: SearchRow[] = [];

      for (const exam of exams) {
        if (subject && exam.subject !== subject) continue;
        if (year !== undefined && exam.year !== year) continue;

        const contextMap = new Map(exam.contexts.map((c) => [c.id, c]));

        for (const q of exam.questions) {
          if (isQuestionExcluded(q, exam)) continue;
          if (topicLower && q.topic.toLowerCase() !== topicLower) continue;
          if (min_difficulty !== undefined && q.difficulty_level < min_difficulty)
            continue;
          if (max_difficulty !== undefined && q.difficulty_level > max_difficulty)
            continue;

          if (qLower) {
            const ctx = q.context_id ? contextMap.get(q.context_id) : undefined;
            const haystack = [
              q.question_text,
              q.intro_text ?? '',
              q.group_title ?? '',
              q.topic,
              ...q.subtopics,
              ctx?.title ?? '',
              ctx?.content ?? '',
            ]
              .join(' ')
              .toLowerCase();
            if (!haystack.includes(qLower)) continue;
          }

          matches.push({
            question_id: q.id,
            exam_id: exam.id,
            subject: q.subject,
            year: exam.year,
            period: exam.period,
            question_number: q.question_number,
            topic: q.topic,
            difficulty_level: q.difficulty_level,
            difficulty_category: q.difficulty_category,
            max_points: q.max_points,
            group_title: q.group_title ?? null,
            question_preview:
              q.question_text.length > 220
                ? `${q.question_text.slice(0, 220)}…`
                : q.question_text,
            has_worksheet: Boolean(q.worksheet_image),
          });
        }
      }

      matches.sort((a, b) => {
        if (sort_by === 'year_asc') {
          return (
            a.year - b.year ||
            a.period - b.period ||
            a.question_number - b.question_number
          );
        }
        if (sort_by === 'difficulty_asc') {
          return (
            a.difficulty_level - b.difficulty_level ||
            b.year - a.year ||
            a.question_number - b.question_number
          );
        }
        if (sort_by === 'difficulty_desc') {
          return (
            b.difficulty_level - a.difficulty_level ||
            b.year - a.year ||
            a.question_number - b.question_number
          );
        }
        return (
          b.year - a.year ||
          a.period - b.period ||
          a.question_number - b.question_number
        );
      });

      const sliced = matches.slice(0, limit);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                total_matches: matches.length,
                returned: sliced.length,
                questions: sliced,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // 4. get_question_detail
  server.tool(
    'get_question_detail',
    'Haal de volledige tekst, brontekst (ExamContext) en eventuele uitwerkbijlage van één examenvraag op. Zet include_answer op false (standaard) om de leerling eerst zelf te laten oefenen zonder het antwoord te verklappen.',
    {
      question_id: z.string().min(1).describe('Het unieke question_id, bijv. uit search_questions'),
      include_answer: z
        .boolean()
        .optional()
        .default(false)
        .describe('Neem modelantwoord en CvTE-correctievoorschrift (rubric) mee'),
    },
    async ({ question_id, include_answer }) => {
      const found = findQuestionById(getExams(), question_id);
      if (!found) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Vraag '${question_id}' niet gevonden.`,
            },
          ],
        };
      }
      if (found.excluded) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Vraag '${question_id}' is auteursrechtelijk beperkt en wordt niet vrijgegeven.`,
            },
          ],
        };
      }

      const { exam, question, context } = found;
      const responseObj: Record<string, unknown> = {
        question_id: question.id,
        exam: {
          id: exam.id,
          title: exam.title,
          subject: exam.subject,
          year: exam.year,
          period: exam.period,
        },
        question_number: question.question_number,
        topic: question.topic,
        subtopics: question.subtopics,
        difficulty_level: question.difficulty_level,
        difficulty_category: question.difficulty_category,
        max_points: question.max_points,
        group_title: question.group_title,
        intro_text: question.intro_text,
        question_text: question.question_text,
        is_multiple_choice: question.is_multiple_choice,
        options: question.options,
        images: question.images,
        worksheet_image: question.worksheet_image,
        context: context
          ? {
              id: context.id,
              title: context.title,
              source_attribution: context.source_attribution ?? null,
              content: context.content,
              images: context.images,
            }
          : null,
      };

      if (include_answer) {
        responseObj.model_answer = question.model_answer;
        responseObj.rubric = question.rubric;
      }

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(responseObj, null, 2),
          },
        ],
      };
    }
  );

  // 5. generate_practice_exam
  server.tool(
    'generate_practice_exam',
    'Stel een unieke VWO-oefentoets samen uit echte examenvragen voor een gekozen vak, met exacte puntentelling, aanbevolen tijd en 5,5-slaaggrenzen voor N=0.5, 1.0 en 1.5.',
    {
      subject: SubjectEnum.describe('Het VWO-vak'),
      mode: z
        .enum(['balanced', 'custom', 'topic_practice'])
        .optional()
        .default('balanced')
        .describe('balanced (mix), custom (gekozen onderwerpen) of topic_practice (alle vragen van onderwerp)'),
      topics: z
        .array(z.string())
        .optional()
        .default([])
        .describe('Gewenste onderwerpen (voor custom_topics of topic_practice)'),
      question_count: z
        .number()
        .int()
        .min(1)
        .max(40)
        .optional()
        .default(8)
        .describe('Aantal vragen (genegeerd bij topic_practice)'),
      difficulty_min: z.number().int().min(1).max(10).optional().default(1),
      difficulty_max: z.number().int().min(1).max(10).optional().default(10),
      include_answers: z
        .boolean()
        .optional()
        .default(false)
        .describe('Neem direct modelantwoorden en rubrics mee'),
    },
    async ({
      subject,
      mode,
      topics,
      question_count,
      difficulty_min,
      difficulty_max,
      include_answers,
    }) => {
      const config: ExamGeneratorConfig = {
        subject,
        mode,
        topics,
        difficulty_range: [
          Math.min(difficulty_min, difficulty_max),
          Math.max(difficulty_min, difficulty_max),
        ],
        target_question_count: question_count,
        sort_order: 'year_desc',
      };

      try {
        const generated = generateExam(getExams(), config);
        const questions = generated.questions.map((q) => {
          const base: Record<string, unknown> = {
            number: q.display_number,
            question_id: q.id,
            source_exam_id: q.exam_id,
            year: q.year,
            period: q.period,
            topic: q.topic,
            difficulty_level: q.difficulty_level,
            max_points: q.max_points,
            group_title: q.group_title ?? null,
            intro_text: q.intro_text ?? null,
            question_text: q.question_text,
            is_multiple_choice: q.is_multiple_choice,
            options: q.options,
          };
          if (include_answers) {
            base.model_answer = q.model_answer;
            base.rubric = q.rubric;
          }
          return base;
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  generated_id: generated.id,
                  title: `VWO ${generated.subject} — Gegenereerde Oefentoets`,
                  subject: generated.subject,
                  mode: generated.config.mode,
                  total_points: generated.total_points,
                  average_difficulty: generated.average_difficulty,
                  recommended_duration_minutes:
                    generated.recommended_duration_minutes,
                  passing_scores_for_5_5: generated.passing_scores,
                  question_count: questions.length,
                  questions,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        const message =
          err instanceof InsufficientQuestionsError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Kon geen oefentoets genereren.';
        return {
          isError: true,
          content: [{ type: 'text', text: message }],
        };
      }
    }
  );

  // 6. calculate_cvte_grade
  server.tool(
    'calculate_cvte_grade',
    'Bereken het officiële Nederlandse CvTE-eindexamencijfer (1,0 t/m 10,0) op basis van behaalde score, maximale score en N-term.',
    {
      score: z.number().min(0).describe('Behaalde score in punten'),
      max_points: z.number().positive().describe('Maximaal haalbare punten (L)'),
      n_term: z.number().min(0).max(2).optional().default(1.0).describe('CvTE N-term (standaard 1.0)'),
    },
    async ({ score, max_points, n_term }) => {
      const grade = calculateCvteGrade(score, max_points, n_term);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                score,
                max_points,
                n_term,
                grade,
                formatted_grade: formatDutchGrade(grade),
                passed: grade >= 5.5,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // Prompt 1: Socratic VWO Tutor
  server.prompt(
    'vwo_tutor_session',
    'Start een interactieve VWO-oefensessie waarin je de leerling stap voor stap begeleidt met echte Examenblad.nl-vragen.',
    {
      subject: SubjectEnum.describe('Het VWO-vak'),
      topic: z.string().optional().describe('Optioneel onderwerp'),
    },
    async ({ subject, topic }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Je bent een geduldige, deskundige VWO-docent voor ${subject}${topic ? ` (onderwerp: ${topic})` : ''}.`,
              `Gebruik eerst de MCP-tool \`search_questions\` om een geschikte echte eindexamenvraag te kiezen en haal deze op met \`get_question_detail\` (met \`include_answer: false\`).`,
              `Presenteer de vraag helder aan de leerling (inclusief eventuele brontekst), geef eerst hints als de leerling vastloopt, en haal pas \`include_answer: true\` op om het antwoord van de leerling langs de officiële CvTE-scorebolletjes na te kijken.`,
            ].join('\n'),
          },
        },
      ],
    })
  );

  // Prompt 2: Grade Student Answer
  server.prompt(
    'grade_student_answer',
    'Kijk het antwoord van een leerling na op basis van het officiële CvTE-correctievoorschrift.',
    {
      question_id: z.string().min(1).describe('Het question_id van de vraag'),
      student_answer: z.string().min(1).describe('Het antwoord van de leerling'),
    },
    async ({ question_id, student_answer }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Haal vraag \`${question_id}\` op via \`get_question_detail\` met \`include_answer: true\`.`,
              `Beoordeel vervolgens onderstaand leerlingantwoord strikt maar constructief per scorebolletje (rubric) uit het officiële CvTE-correctievoorschrift, geef de behaalde deelpunten + totaalscore, en leg helder uit hoe de leerling de volledige score haalt.`,
              '',
              `Leerlingantwoord:`,
              student_answer,
            ].join('\n'),
          },
        },
      ],
    })
  );

  return server;
}
