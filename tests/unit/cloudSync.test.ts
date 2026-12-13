import { describe, expect, it } from 'vitest';

import { formatFirebaseAuthError } from '@/components/AuthProvider';
import { getDefaultAiSettings } from '@/lib/aiStorage';
import {
  mergeAiSettings,
  mergeMockAttempts,
  mergeProgressMaps,
} from '@/lib/cloudSync';
import { MockExamAttempt } from '@/lib/progressStorage';
import { QuestionProgress } from '@/types/exam';

describe('cloudSync merge helpers', () => {
  it('merges cloud API keys without losing local keys when cloud key is empty', () => {
    const local = {
      ...getDefaultAiSettings(),
      activeProvider: 'openai' as const,
      keys: {
        gemini: 'local-gem-key',
        openai: 'local-openai-key',
        anthropic: '',
      },
    };
    const cloud = {
      activeProvider: 'claude' as unknown as 'anthropic',
      keys: {
        gemini: 'cloud-gem-key',
        openai: '',
        anthropic: 'cloud-claude-key',
      },
      models: {
        gemini: 'gemini-2.5-flash',
        openai: 'gpt-4o-mini',
        anthropic: 'claude-3-5-haiku-latest',
      },
    };

    const merged = mergeAiSettings(local, cloud);
    expect(merged.keys.gemini).toBe('cloud-gem-key');
    expect(merged.keys.openai).toBe('local-openai-key');
    expect(merged.keys.anthropic).toBe('cloud-claude-key');
  });

  it('merges question progress keeping the newest completed state and local canvas annotation', () => {
    const local: Record<string, QuestionProgress> = {
      q1: {
        question_id: 'q1',
        completed: true,
        self_score: 2,
        completed_at: '2026-12-10T10:00:00.000Z',
        notes: 'local note',
        canvas_annotation_data_url: 'data:image/png;base64,abc',
      },
      q2: {
        question_id: 'q2',
        completed: false,
        self_score: null,
        completed_at: null,
        notes: null,
        canvas_annotation_data_url: null,
      },
    };
    const cloud: Record<string, QuestionProgress> = {
      q1: {
        question_id: 'q1',
        completed: true,
        self_score: 3,
        completed_at: '2026-12-12T10:00:00.000Z',
        notes: 'newer cloud note',
        canvas_annotation_data_url: null,
      },
      q3: {
        question_id: 'q3',
        completed: true,
        self_score: 4,
        completed_at: '2026-12-11T10:00:00.000Z',
        notes: null,
        canvas_annotation_data_url: null,
      },
    };

    const merged = mergeProgressMaps(local, cloud);
    expect(merged.q1.self_score).toBe(3);
    expect(merged.q1.notes).toBe('newer cloud note');
    expect(merged.q1.canvas_annotation_data_url).toBe('data:image/png;base64,abc');
    expect(merged.q2.completed).toBe(false);
    expect(merged.q3.completed).toBe(true);
  });

  it('deduplicates and sorts mock attempts newest first', () => {
    const a1: MockExamAttempt = {
      id: 'att-1',
      exam_id: 'vwo-na-2024-1',
      exam_title: 'Natuurkunde 2024 TV1',
      subject: 'Natuurkunde',
      score: 50,
      max_points: 75,
      n_term: 1.0,
      grade: 7.0,
      duration_seconds: 3600,
      completed_at: '2026-12-01T10:00:00.000Z',
    };
    const a2: MockExamAttempt = {
      ...a1,
      id: 'att-2',
      grade: 8.2,
      completed_at: '2026-12-12T10:00:00.000Z',
    };

    const merged = mergeMockAttempts([a1], [a1, a2]);
    expect(merged.map((m) => m.id)).toEqual(['att-2', 'att-1']);
  });

  it('formats common Firebase Auth error codes into Dutch messages', () => {
    expect(formatFirebaseAuthError({ code: 'auth/invalid-credential' })).toContain(
      'Onjuist e-mailadres'
    );
    expect(formatFirebaseAuthError({ code: 'auth/weak-password' })).toContain(
      'minimaal 6 tekens'
    );
  });
});
