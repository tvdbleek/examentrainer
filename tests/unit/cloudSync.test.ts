import { describe, expect, it } from 'vitest';

import { formatFirebaseAuthError } from '@/components/AuthProvider';
import { getDefaultAiSettings } from '@/lib/aiStorage';
import {
  MAX_CLOUD_ANNOTATIONS_BYTES,
  MAX_CLOUD_BOOKMARKS,
  MAX_CLOUD_HIGHLIGHTS_PER_QUESTION,
  MAX_CLOUD_HIGHLIGHT_KEYS,
  mergeAiSettings,
  mergeBookmarksMaps,
  mergeHighlightsMaps,
  mergeMockAttempts,
  mergeProgressMaps,
  sanitizeAnnotationsForCloud,
  sanitizeProgressForCloud,
} from '@/lib/cloudSync';
import { MockExamAttempt, TextHighlight } from '@/lib/progressStorage';
import { BookmarkEntry, QuestionProgress } from '@/types/exam';

describe('cloudSync merge helpers', () => {
  it('merges cloud API keys without losing local keys when cloud key is empty', () => {
    const local = {
      ...getDefaultAiSettings(),
      activeProvider: 'openai' as const,
      keys: {
        gemma_cloud: '',
        gemini: 'local-gem-key',
        openai: 'local-openai-key',
        anthropic: '',
        webllm: '',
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

  it('preserves and merges difficult flag and spaced_repetition across cloud sync', () => {
    const sanitized = sanitizeProgressForCloud({
      q1: {
        question_id: 'q1',
        completed: true,
        self_score: 1,
        completed_at: '2026-12-10T10:00:00.000Z',
        canvas_annotation_data_url: 'data:image/png;base64,huge',
        difficult: true,
        spaced_repetition: {
          interval_days: 3,
          repetitions: 1,
          next_review_at: '2026-12-13T10:00:00.000Z',
          last_reviewed_at: '2026-12-10T10:00:00.000Z',
          last_reason: 'difficult_flag',
        },
      },
    });
    expect(sanitized.q1.canvas_annotation_data_url).toBeNull();
    expect(sanitized.q1.difficult).toBe(true);
    expect(sanitized.q1.spaced_repetition?.interval_days).toBe(3);

    const merged = mergeProgressMaps(
      {
        q1: {
          question_id: 'q1',
          completed: true,
          self_score: 2,
          completed_at: '2026-12-10T10:00:00.000Z',
          difficult: false,
          spaced_repetition: {
            interval_days: 1,
            repetitions: 0,
            next_review_at: '2026-12-11T10:00:00.000Z',
            last_reviewed_at: '2026-12-10T10:00:00.000Z',
            last_reason: 'low_score',
          },
        },
      },
      {
        q1: {
          question_id: 'q1',
          completed: true,
          self_score: 2,
          completed_at: '2026-12-10T10:00:00.000Z',
          difficult: true,
          spaced_repetition: {
            interval_days: 3,
            repetitions: 1,
            next_review_at: '2026-12-15T10:00:00.000Z',
            last_reviewed_at: '2026-12-12T10:00:00.000Z',
            last_reason: 'difficult_flag',
          },
        },
      }
    );

    expect(merged.q1.difficult).toBe(true);
    expect(merged.q1.spaced_repetition?.interval_days).toBe(3);
    expect(merged.q1.spaced_repetition?.last_reviewed_at).toBe(
      '2026-12-12T10:00:00.000Z'
    );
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

  it('merges highlights and bookmarks additively without duplicates', () => {
    const localHighlights: Record<string, TextHighlight[]> = {
      q1: [
        {
          id: 'hl-1',
          text: 'snelheid',
          color: 'yellow',
          created_at: '2026-12-10T10:00:00.000Z',
        },
      ],
    };
    const cloudHighlights: Record<string, TextHighlight[]> = {
      q1: [
        {
          id: 'hl-2',
          text: 'Snelheid', // same text & color -> deduplicated
          color: 'yellow',
          created_at: '2026-12-11T10:00:00.000Z',
        },
        {
          id: 'hl-3',
          text: 'versnelling',
          color: 'green',
          created_at: '2026-12-11T10:01:00.000Z',
        },
      ],
      q2: [
        {
          id: 'hl-4',
          text: 'impulsbehoud',
          color: 'blue',
          created_at: '2026-12-11T10:02:00.000Z',
        },
      ],
    };

    const mergedHl = mergeHighlightsMaps(localHighlights, cloudHighlights);
    expect(mergedHl.q1).toHaveLength(2);
    expect(mergedHl.q2).toHaveLength(1);

    const localBookmarks: Record<string, BookmarkEntry> = {
      q1: { question_id: 'q1', created_at: '2026-12-10T09:00:00.000Z' },
    };
    const cloudBookmarks: Record<string, BookmarkEntry> = {
      q1: { question_id: 'q1', created_at: '2026-12-12T09:00:00.000Z' },
      q3: { question_id: 'q3', created_at: '2026-12-11T09:00:00.000Z' },
    };
    const mergedBm = mergeBookmarksMaps(localBookmarks, cloudBookmarks);
    expect(Object.keys(mergedBm).sort()).toEqual(['q1', 'q3']);
    expect(mergedBm.q1.created_at).toBe('2026-12-12T09:00:00.000Z');
  });

  it('enforces key limits and <= 750KB byte budget in sanitizeAnnotationsForCloud', () => {
    const oversizedHighlights: Record<string, TextHighlight[]> = {};
    for (let q = 0; q < 2100; q += 1) {
      oversizedHighlights[`q-${q}`] = [
        {
          id: `hl-${q}`,
          text: 'X'.repeat(390),
          color: 'yellow',
          created_at: new Date(1700000000000 + q * 1000).toISOString(),
        },
      ];
    }
    // Also test per-question cap > 60 (with newest timestamps so it survives eviction)
    oversizedHighlights['q-2099'] = Array.from({ length: 80 }, (_, idx) => ({
      id: `hl-many-${idx}`,
      text: `Tekst ${idx}`,
      color: 'green',
      created_at: new Date(1800000000000 + idx * 1000).toISOString(),
    }));

    const oversizedBookmarks: Record<string, BookmarkEntry> = {};
    for (let b = 0; b < 2100; b += 1) {
      oversizedBookmarks[`bm-${b}`] = {
        question_id: `bm-${b}`,
        created_at: new Date(1700000000000 + b * 1000).toISOString(),
      };
    }

    const sanitized = sanitizeAnnotationsForCloud(
      oversizedHighlights,
      oversizedBookmarks,
      '2026-12-14T12:00:00.000Z'
    );

    expect(Object.keys(sanitized.highlights).length).toBeLessThanOrEqual(
      MAX_CLOUD_HIGHLIGHT_KEYS
    );
    expect(Object.keys(sanitized.bookmarks).length).toBeLessThanOrEqual(
      MAX_CLOUD_BOOKMARKS
    );
    for (const list of Object.values(sanitized.highlights)) {
      expect(list.length).toBeLessThanOrEqual(MAX_CLOUD_HIGHLIGHTS_PER_QUESTION);
    }

    const bytes = new TextEncoder().encode(JSON.stringify(sanitized)).length;
    expect(bytes).toBeLessThanOrEqual(MAX_CLOUD_ANNOTATIONS_BYTES);
    // Newest entries are preserved while oldest are evicted
    expect(sanitized.highlights['q-2099']).toBeDefined();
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
