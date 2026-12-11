import { NextRequest, NextResponse } from 'next/server';

import { QuestionFilter, QuestionSortOrder } from '@/lib/questionBank';
import { getServerQuestionBank } from '@/lib/questionBankServer';
import { SUBJECTS, Subject } from '@/types/exam';

export const dynamic = 'force-dynamic';

const VALID_SORT_ORDERS: readonly QuestionSortOrder[] = [
  'difficulty_asc',
  'difficulty_desc',
  'year_desc',
  'year_asc',
];

function isValidSubject(value: string): value is Subject {
  return (SUBJECTS as readonly string[]).includes(value);
}

function isValidSortOrder(value: string): value is QuestionSortOrder {
  return (VALID_SORT_ORDERS as readonly string[]).includes(value);
}

export async function GET(request: NextRequest) {
  try {
    const repo = getServerQuestionBank();
    const { searchParams } = new URL(request.url);

    const examId = searchParams.get('examId')?.trim();
    if (examId) {
      const exam = await repo.getExamById(examId);
      if (!exam) {
        return NextResponse.json(
          { error: `Examen '${examId}' niet gevonden.` },
          { status: 404 }
        );
      }
      return NextResponse.json({ exam });
    }

    const filter: QuestionFilter = {};

    const subjectParam = searchParams.get('subject')?.trim();
    if (subjectParam && subjectParam !== 'ALL') {
      if (!isValidSubject(subjectParam)) {
        return NextResponse.json(
          { error: `Ongeldig vak: '${subjectParam}'.` },
          { status: 400 }
        );
      }
      filter.subject = subjectParam;
    }

    const topicParam = searchParams.get('topic')?.trim();
    if (topicParam && topicParam !== 'ALL') {
      filter.topic = topicParam;
    }

    const minDiffParam = searchParams.get('minDifficulty');
    if (minDiffParam !== null && minDiffParam.trim() !== '') {
      const parsed = Number(minDiffParam);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10) {
        return NextResponse.json(
          { error: 'minDifficulty moet tussen 1 en 10 liggen.' },
          { status: 400 }
        );
      }
      filter.minDifficulty = Math.round(parsed);
    }

    const maxDiffParam = searchParams.get('maxDifficulty');
    if (maxDiffParam !== null && maxDiffParam.trim() !== '') {
      const parsed = Number(maxDiffParam);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10) {
        return NextResponse.json(
          { error: 'maxDifficulty moet tussen 1 en 10 liggen.' },
          { status: 400 }
        );
      }
      filter.maxDifficulty = Math.round(parsed);
    }

    const searchQuery = searchParams.get('searchQuery')?.trim();
    if (searchQuery) {
      filter.searchQuery = searchQuery;
    }

    const sortByParam = searchParams.get('sortBy')?.trim();
    if (sortByParam && isValidSortOrder(sortByParam)) {
      filter.sortBy = sortByParam;
    }

    const [exams, questions] = await Promise.all([
      repo.getAllExams(),
      repo.getQuestions(filter),
    ]);

    return NextResponse.json({ exams, questions });
  } catch (error) {
    console.error('GET /api/exams error:', error);
    return NextResponse.json(
      { error: 'Kon examengegevens niet laden.' },
      { status: 500 }
    );
  }
}
