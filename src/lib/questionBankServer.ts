import fs from 'node:fs';
import path from 'node:path';

import {
  compareExamsCanonical,
  createQuestionBank,
  QuestionBankRepository,
} from '@/lib/questionBank';
import { Exam } from '@/types/exam';

const DEFAULT_EXAMS_DIR = path.join(process.cwd(), 'data', 'exams');

/**
 * Loads all validated Exam JSON files from /data/exams/*.json on the server.
 * Swapping to Supabase later only requires replacing this server adapter.
 */
export function loadExamsFromDirectory(examsDir: string = DEFAULT_EXAMS_DIR): Exam[] {
  if (!fs.existsSync(examsDir)) {
    return [];
  }

  const files = fs
    .readdirSync(examsDir)
    .filter((file) => file.endsWith('.json'))
    .sort((a, b) => a.localeCompare(b));

  const exams: Exam[] = [];
  for (const file of files) {
    const fullPath = path.join(examsDir, file);
    const raw = fs.readFileSync(fullPath, 'utf-8');
    const parsed = JSON.parse(raw) as Exam;
    exams.push(parsed);
  }

  exams.sort(compareExamsCanonical);

  return exams;
}

export function getServerQuestionBank(
  examsDir: string = DEFAULT_EXAMS_DIR
): QuestionBankRepository {
  const exams = loadExamsFromDirectory(examsDir);
  return createQuestionBank(exams);
}
