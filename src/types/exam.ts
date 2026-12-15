export type Subject =
  | 'Natuurkunde'
  | 'Scheikunde'
  | 'Wiskunde A'
  | 'Wiskunde B'
  | 'Wiskunde C'
  | 'Wiskunde D'
  | 'Biologie'
  | 'Economie'
  | 'Bedrijfseconomie'
  | 'Geschiedenis'
  | 'Aardrijkskunde'
  | 'Maatschappijwetenschappen'
  | 'Filosofie'
  | 'Nederlands'
  | 'Engels'
  | 'Duits'
  | 'Frans'
  | 'BSM';

export type DifficultyCategory = 'makkelijk' | 'gemiddeld' | 'moeilijk';

export const SUBJECTS: readonly Subject[] = [
  'Natuurkunde',
  'Scheikunde',
  'Wiskunde A',
  'Wiskunde B',
  'Wiskunde C',
  'Wiskunde D',
  'Biologie',
  'Economie',
  'Bedrijfseconomie',
  'Geschiedenis',
  'Aardrijkskunde',
  'Maatschappijwetenschappen',
  'Filosofie',
  'Nederlands',
  'Engels',
  'Duits',
  'Frans',
  'BSM',
] as const;

export function subjectToSlug(subject: Subject): string {
  return subject.toLowerCase().replace(/\s+/g, '-');
}

export const SUBJECT_TOPICS: Record<Subject, readonly string[]> = {
  Natuurkunde: [
    'Mechanica',
    'Elektriciteit & Magnetisme',
    'Straling & Materie',
    'Trillingen & Golven',
    'Astrofysica',
    'Quantumwereld & Relativiteit',
  ],
  Scheikunde: [
    'Zuren & Basen',
    'Redox & Elektrochemie',
    'Koolstofchemie',
    'Reactiesnelheid & Evenwicht',
    'Analytische Chemie',
    'Groene Chemie & Materialen',
  ],
  'Wiskunde A': [
    'Algebra & Functies',
    'Veranderingen & Differentiëren',
    'Kansrekening & Telproblemen',
    'Statistiek & Normale Verdeling',
    'Rijen & Groeimodellen',
  ],
  'Wiskunde B': [
    'Functies & Grafieken',
    'Differentiaalrekening',
    'Integraalrekening',
    'Goniometrie',
    'Meetkunde met Coördinaten',
    'Vectoren',
  ],
  'Wiskunde C': [
    'Logisch Redeneren',
    'Functies & Grafieken',
    'Kansrekening & Statistiek',
    'Vorm & Ruimte (Perspectief & Symmetrie)',
    'Rijen & Groeimodellen',
  ],
  'Wiskunde D': [
    'Kansrekening & Statistiek',
    'Complexe Getallen',
    'Dynamische Modellen',
    'Matrices & Grafen',
    'Ruimtemeetkunde',
  ],
  Biologie: [
    'Celbiologie & Stofwisseling',
    'Genetica & Evolutie',
    'Ecologie & Duurzaamheid',
    'Regeling & Waarneming (Zenuwstelsel/Hormonen)',
    'Afweer & Gezondheid',
    'Voortplanting',
  ],
  Economie: [
    'Marktwerking & Prijsvorming',
    'Speltheorie & Onderhandelen',
    'Risico, Informatie & Verzekeren',
    'Welvaart, Groei & Conjunctuur',
    'Geld, Banken & Inflatie',
    'Internationale Handel & Wisselkoersen',
  ],
  Bedrijfseconomie: [
    'Organisatie & Rechtsvormen',
    'Financiering & Vermogensmarkt',
    'Investeringsselectie & Renterekening',
    'Kosten, Kostprijs & Break-even',
    'Financiële Verslaggeving (Balans & Liquiditeit)',
    'Marketing & Personeelsbeleid',
  ],
  Geschiedenis: [
    'Oudheid & Middeleeuwen',
    'Vroegmoderne Tijd (Republiek & Verlichting)',
    'Moderne Tijd (19e Eeuw & Industrialisatie)',
    'Wereldoorlogen & Interbellum',
    'Koude Oorlog & Dekolonisatie',
    'Nederland & Europa na 1945',
  ],
  Aardrijkskunde: [
    'Wereld (Globalisering & Ongelijkheid)',
    'Aarde (Klimaat & Landschap)',
    'Gebieden (Zuid-Amerika / Zuidoost-Azië)',
    'Leefomgeving (Waterbeheer & Stedelijke Gebieden)',
  ],
  Maatschappijwetenschappen: [
    'Vorming & Socialisatie',
    'Verhouding & Sociale Ongelijkheid',
    'Binding & Sociale Cohesie',
    'Verandering & Globalisering',
    'Politiek, Macht & Democratie',
  ],
  Filosofie: [
    'Kennisleer & Wetenschapsfilosofie',
    'Ethiek & Moraal',
    'Mensbeeld & Bewustzijn',
    'Politieke & Sociale Filosofie',
    'Techniek, Natuur & Taal',
  ],
  Nederlands: [
    'Tekstbegrip & Structuur',
    'Argumentatieleer',
    'Samenvatten',
    'Stijl & Toon',
  ],
  Engels: [
    'Hoofdgedachte & Conclusies',
    'Detailvragen & Citeervragen',
    'Toon, Houding & Doel',
    'Tekstverbanden & Gatenteksten',
  ],
  Duits: [
    'Hoofdgedachte & Conclusies',
    'Detailvragen & Citeervragen',
    'Toon, Houding & Doel',
    'Tekstverbanden & Gatenteksten',
  ],
  Frans: [
    'Hoofdgedachte & Conclusies',
    'Detailvragen & Citeervragen',
    'Toon, Houding & Doel',
    'Tekstverbanden & Gatenteksten',
  ],
  BSM: [
    'Bewegen en regelen',
    'Bewegen en gezondheid',
    'Bewegen en samenleving',
    'Bewegen en sport',
  ],
} as const;

export const SUBJECT_DURATION_MINUTES: Record<Subject, number> = {
  Natuurkunde: 180,
  Scheikunde: 180,
  'Wiskunde A': 180,
  'Wiskunde B': 180,
  'Wiskunde C': 180,
  'Wiskunde D': 180,
  Biologie: 180,
  Economie: 180,
  Bedrijfseconomie: 180,
  Geschiedenis: 180,
  Aardrijkskunde: 180,
  Maatschappijwetenschappen: 180,
  Filosofie: 180,
  Nederlands: 180,
  Engels: 150,
  Duits: 150,
  Frans: 150,
  BSM: 120,
} as const;

export const SUBJECT_MINUTES_PER_POINT: Record<Subject, number> = {
  Natuurkunde: 2.4,
  Scheikunde: 2.4,
  'Wiskunde A': 2.3,
  'Wiskunde B': 2.3,
  'Wiskunde C': 2.4,
  'Wiskunde D': 2.4,
  Biologie: 2.3,
  Economie: 2.6,
  Bedrijfseconomie: 2.6,
  Geschiedenis: 2.6,
  Aardrijkskunde: 2.6,
  Maatschappijwetenschappen: 2.7,
  Filosofie: 2.8,
  Nederlands: 3.5,
  Engels: 3.2,
  Duits: 3.2,
  Frans: 3.2,
  BSM: 2.4,
} as const;

export interface RubricCriterion {
  criterion: string;
  points: number;
  notes?: string | null;
}

export interface ExamContextParagraph {
  number: number;
  start_line?: number | null;
  text: string;
}

export interface ExamContext {
  id: string;
  title: string;
  content: string;
  paragraphs?: ExamContextParagraph[] | null;
  source_attribution?: string | null;
  images: string[];
  copyright_restricted: boolean;
}

export interface Question {
  id: string;
  exam_id: string;
  question_number: number;
  subject: Subject;
  topic: string;
  subtopics: string[];
  group_title?: string | null;
  intro_text?: string | null;
  question_text: string;
  max_points: number;
  p_value?: number | null;
  difficulty_level: number;
  difficulty_category: DifficultyCategory;
  context_id?: string | null;
  images: string[];
  worksheet_image?: string | null;
  rubric: RubricCriterion[];
  model_answer: string;
  is_multiple_choice: boolean;
  options: string[];
  copyright_restricted: boolean;
}

export interface Exam {
  id: string;
  subject: Subject;
  year: number;
  period: 1 | 2 | 3;
  title: string;
  duration_minutes: number;
  n_term: number | null;
  max_points: number;
  source_url: string;
  is_official_cse: boolean;
  contexts: ExamContext[];
  questions: Question[];
}

export interface EnrichedQuestion extends Question {
  exam_title: string;
  year: number;
  period: 1 | 2 | 3;
  is_official_cse: boolean;
  exam_n_term: number | null;
  context: ExamContext | null;
}

export type SpacedRepetitionIntervalDays = 1 | 3 | 7;

export interface SpacedRepetitionState {
  interval_days: SpacedRepetitionIntervalDays;
  repetitions: number;
  next_review_at: string; // ISO-8601 UTC timestamp
  last_reviewed_at: string | null;
  last_reason: 'low_score' | 'difficult_flag';
}

export interface QuestionProgress {
  question_id: string;
  completed: boolean;
  self_score: number | null;
  completed_at: string | null;
  notes?: string | null;
  canvas_annotation_data_url?: string | null;
  difficult?: boolean;
  spaced_repetition?: SpacedRepetitionState | null;
}

export interface BookmarkEntry {
  question_id: string;
  created_at: string; // ISO-8601
}

export interface StudyPlanConfig {
  subjects: Subject[];
  weeklyHours: number;
  examTargetDate?: string | null; // YYYY-MM-DD
}

export interface StudyPlanBlock {
  id: string;
  dayIndex: number; // 0 = Maandag .. 6 = Zondag
  dayLabel: string;
  subject: Subject;
  topic: string;
  durationMinutes: number;
  focusReason: 'zwak_onderwerp' | 'foutenboek' | 'oefening';
  recommendedQuestionCount: number;
  notes?: string;
}

export interface StudyPlan {
  id: string;
  created_at: string;
  config: StudyPlanConfig;
  blocks: StudyPlanBlock[];
  aiSummary?: string | null;
}

export interface PomodoroSettings {
  workMinutes: number;
  breakMinutes: number;
}

export type QuestionSortOrder =
  | 'difficulty_asc'
  | 'difficulty_desc'
  | 'year_desc'
  | 'year_asc';

export interface ExamGeneratorConfig {
  subject: Subject;
  mode: 'custom' | 'balanced' | 'topic_practice';
  topics: string[];
  difficulty_range: [number, number];
  target_question_count?: number | null;
  target_points?: number | null;
  exclude_completed?: boolean | null;
  seed?: string | number | null;
  sort_order?: QuestionSortOrder | null;
}

export interface GeneratedQuestion extends EnrichedQuestion {
  display_number: number;
}

export interface PassingScores {
  n_0_5: number;
  n_1_0: number;
  n_1_5: number;
}

export interface GeneratedExam {
  id: string;
  subject: Subject;
  created_at: string;
  config: ExamGeneratorConfig;
  questions: GeneratedQuestion[];
  contexts: ExamContext[];
  total_points: number;
  average_difficulty: number;
  recommended_duration_minutes: number;
  passing_scores: PassingScores;
}
