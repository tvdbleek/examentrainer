import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';

import { FIREBASE_CONFIG } from '../src/lib/firebase';
import { MockExamAttempt } from '../src/lib/progressStorage';
import { QuestionProgress } from '../src/types/exam';

export interface McpAccountProgressData {
  uid: string;
  email: string;
  progress: Record<string, QuestionProgress>;
  mockAttempts: MockExamAttempt[];
  updatedAt: string | null;
}

export interface McpAccountCredentials {
  email?: string;
  password?: string;
}

function getMcpFirebase() {
  const app =
    getApps().length > 0
      ? getApp()
      : initializeApp(FIREBASE_CONFIG, 'vwo-examentrainer-mcp');
  return {
    auth: getAuth(app),
    db: getFirestore(app),
  };
}

export function resolveAccountCredentials(
  override?: McpAccountCredentials
): { email: string; password: string } | null {
  const email = (
    override?.email ??
    process.env.EXAMENTRAINER_EMAIL ??
    ''
  ).trim();
  const password = (
    override?.password ??
    process.env.EXAMENTRAINER_PASSWORD ??
    ''
  ).trim();

  if (!email || !password) {
    return null;
  }
  return { email, password };
}

export async function fetchAccountProgressFromFirestore(
  override?: McpAccountCredentials
): Promise<McpAccountProgressData> {
  const creds = resolveAccountCredentials(override);
  if (!creds) {
    throw new Error(
      'Geen Examentrainer-account ingesteld. Voeg EXAMENTRAINER_EMAIL en EXAMENTRAINER_PASSWORD toe aan de env-sectie van je MCP-configuratie.'
    );
  }

  const { auth, db } = getMcpFirebase();
  const userCred = await signInWithEmailAndPassword(
    auth,
    creds.email,
    creds.password
  );
  const uid = userCred.user.uid;

  const snap = await getDoc(doc(db, 'users', uid, 'private', 'progress'));
  if (!snap.exists()) {
    return {
      uid,
      email: creds.email,
      progress: {},
      mockAttempts: [],
      updatedAt: null,
    };
  }

  const data = snap.data() as {
    progress?: Record<string, QuestionProgress>;
    mockAttempts?: MockExamAttempt[];
    updatedAt?: string;
  };

  return {
    uid,
    email: creds.email,
    progress: data.progress && typeof data.progress === 'object' ? data.progress : {},
    mockAttempts: Array.isArray(data.mockAttempts) ? data.mockAttempts : [],
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
  };
}

export async function saveQuestionCompletionToFirestore(
  input: {
    question_id: string;
    completed: boolean;
    self_score?: number | null;
    notes?: string | null;
  },
  override?: McpAccountCredentials
): Promise<{
  uid: string;
  email: string;
  entry: QuestionProgress;
  total_completed: number;
}> {
  const current = await fetchAccountProgressFromFirestore(override);
  const existing = current.progress[input.question_id];

  const entry: QuestionProgress = {
    question_id: input.question_id,
    completed: input.completed,
    self_score:
      input.self_score !== undefined
        ? input.self_score
        : (existing?.self_score ?? null),
    completed_at: input.completed ? new Date().toISOString() : null,
    notes:
      input.notes !== undefined ? input.notes : (existing?.notes ?? null),
    canvas_annotation_data_url: null,
  };

  const nextProgress: Record<string, QuestionProgress> = {
    ...current.progress,
    [input.question_id]: entry,
  };

  const { db } = getMcpFirebase();
  await setDoc(doc(db, 'users', current.uid, 'private', 'progress'), {
    progress: nextProgress,
    mockAttempts: current.mockAttempts.slice(0, 50),
    updatedAt: new Date().toISOString(),
  });

  const totalCompleted = Object.values(nextProgress).filter(
    (p) => p.completed
  ).length;

  return {
    uid: current.uid,
    email: current.email,
    entry,
    total_completed: totalCompleted,
  };
}
