import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createExamentrainerMcpServer } from '../../mcp/createExamentrainerMcpServer';

describe('VWO Examentrainer MCP Server', () => {
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeAll(async () => {
    const server = createExamentrainerMcpServer();
    client = new Client({
      name: 'mcp-test-client',
      version: '1.0.0',
    });

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    closeAll = async () => {
      await client.close();
      await server.close();
    };
  });

  afterAll(async () => {
    await closeAll();
  });

  it('registers all 9 exam & stats tools and 2 tutor prompts', async () => {
    const tools = await client.listTools();
    const toolNames = tools.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      'calculate_cvte_grade',
      'generate_practice_exam',
      'get_account_stats',
      'get_dataset_stats',
      'get_question_detail',
      'list_exams',
      'list_subjects_and_topics',
      'mark_question_completed',
      'search_questions',
    ]);

    const prompts = await client.listPrompts();
    const promptNames = prompts.prompts.map((p) => p.name).sort();
    expect(promptNames).toEqual(['grade_student_answer', 'vwo_tutor_session']);
  });

  it('lists all 8 subjects and loaded exams via list_subjects_and_topics', async () => {
    const result = await client.callTool({
      name: 'list_subjects_and_topics',
      arguments: {},
    });
    const textBlock = (result.content as Array<{ type: string; text: string }>)[0];
    const data = JSON.parse(textBlock.text);

    expect(data.total_exams_loaded).toBeGreaterThanOrEqual(18);
    expect(data.subjects).toHaveLength(18);
  });

  it('searches questions and hides/reveals model_answer based on include_answer', async () => {
    const searchRes = await client.callTool({
      name: 'search_questions',
      arguments: {
        subject: 'Natuurkunde',
        topic: 'Mechanica',
        limit: 3,
      },
    });
    const searchText = (
      searchRes.content as Array<{ type: string; text: string }>
    )[0].text;
    const searchData = JSON.parse(searchText);
    expect(searchData.returned).toBeGreaterThan(0);

    const firstId = searchData.questions[0].question_id as string;

    // Without answer (default)
    const hiddenRes = await client.callTool({
      name: 'get_question_detail',
      arguments: { question_id: firstId, include_answer: false },
    });
    const hiddenData = JSON.parse(
      (hiddenRes.content as Array<{ type: string; text: string }>)[0].text
    );
    expect(hiddenData.question_id).toBe(firstId);
    expect(hiddenData.model_answer).toBeUndefined();
    expect(hiddenData.rubric).toBeUndefined();

    // With answer
    const revealedRes = await client.callTool({
      name: 'get_question_detail',
      arguments: { question_id: firstId, include_answer: true },
    });
    const revealedData = JSON.parse(
      (revealedRes.content as Array<{ type: string; text: string }>)[0].text
    );
    expect(revealedData.model_answer).toBeDefined();
    expect(Array.isArray(revealedData.rubric)).toBe(true);
  });

  it('generates a valid practice exam and calculates CvTE grades', async () => {
    const genRes = await client.callTool({
      name: 'generate_practice_exam',
      arguments: {
        subject: 'Wiskunde B',
        mode: 'balanced',
        question_count: 5,
      },
    });
    const genData = JSON.parse(
      (genRes.content as Array<{ type: string; text: string }>)[0].text
    );
    expect(genData.question_count).toBe(5);
    expect(genData.total_points).toBeGreaterThan(0);
    expect(genData.passing_scores_for_5_5.n_1_0).toBeGreaterThan(0);

    const gradeRes = await client.callTool({
      name: 'calculate_cvte_grade',
      arguments: { score: 50, max_points: 100, n_term: 1.0 },
    });
    const gradeData = JSON.parse(
      (gradeRes.content as Array<{ type: string; text: string }>)[0].text
    );
    expect(gradeData.grade).toBe(5.5);
    expect(gradeData.passed).toBe(true);
  });

  it('returns comprehensive dataset stats via get_dataset_stats', async () => {
    const res = await client.callTool({
      name: 'get_dataset_stats',
      arguments: { subject: 'Natuurkunde' },
    });
    const data = JSON.parse(
      (res.content as Array<{ type: string; text: string }>)[0].text
    );
    expect(data.scope).toBe('Natuurkunde');
    expect(data.total_exams).toBeGreaterThan(0);
    expect(data.total_usable_questions).toBeGreaterThan(0);
    expect(data.average_difficulty).toBeGreaterThanOrEqual(1);
    expect(data.average_difficulty).toBeLessThanOrEqual(10);
    expect(Array.isArray(data.by_year)).toBe(true);
    expect(data.by_subject).toHaveLength(1);
  });

  it('reads personal account stats and saves completed questions via injected account hooks', async () => {
    const searchRes = await client.callTool({
      name: 'search_questions',
      arguments: { subject: 'Natuurkunde', limit: 2 },
    });
    const searchData = JSON.parse(
      (searchRes.content as Array<{ type: string; text: string }>)[0].text
    );
    const q1 = searchData.questions[0].question_id as string;
    const q2 = searchData.questions[1].question_id as string;

    const storedProgress: Record<string, {
      question_id: string;
      completed: boolean;
      self_score: number | null;
      completed_at: string | null;
      notes?: string | null;
      canvas_annotation_data_url?: string | null;
    }> = {
      [q1]: {
        question_id: q1,
        completed: true,
        self_score: 2,
        completed_at: '2026-12-13T10:00:00.000Z',
        notes: 'Goed begrepen',
      },
    };

    const acctServer = createExamentrainerMcpServer({
      fetchAccountProgress: async () => ({
        uid: 'test-uid',
        email: 'leerling@example.nl',
        progress: storedProgress,
        mockAttempts: [
          {
            id: 'mock-1',
            exam_id: 'vwo-natuurkunde-2024-1',
            exam_title: 'Natuurkunde 2024 TV1',
            subject: 'Natuurkunde',
            score: 55,
            max_points: 75,
            n_term: 1.0,
            grade: 7.6,
            duration_seconds: 5400,
            completed_at: '2026-12-12T15:00:00.000Z',
          },
        ],
        updatedAt: '2026-12-13T10:00:00.000Z',
      }),
      saveQuestionCompletion: async (input) => {
        const entry = {
          question_id: input.question_id,
          completed: input.completed,
          self_score: input.self_score ?? null,
          completed_at: input.completed ? '2026-12-13T12:00:00.000Z' : null,
          notes: input.notes ?? null,
          canvas_annotation_data_url: null,
        };
        storedProgress[input.question_id] = entry;
        return {
          uid: 'test-uid',
          email: 'leerling@example.nl',
          entry,
          total_completed: Object.values(storedProgress).filter((p) => p.completed).length,
        };
      },
    });

    const acctClient = new Client({ name: 'acct-test', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([acctServer.connect(st), acctClient.connect(ct)]);

    try {
      const statsRes = await acctClient.callTool({
        name: 'get_account_stats',
        arguments: { subject: 'Natuurkunde' },
      });
      const stats = JSON.parse(
        (statsRes.content as Array<{ type: string; text: string }>)[0].text
      );
      expect(stats.account_email).toBe('leerling@example.nl');
      expect(stats.total_completed).toBe(1);
      expect(stats.mock_exams.count).toBe(1);
      expect(stats.mock_exams.average_grade).toBe(7.6);
      expect(Array.isArray(stats.recommended_focus_topics)).toBe(true);

      const markRes = await acctClient.callTool({
        name: 'mark_question_completed',
        arguments: { question_id: q2, completed: true, self_score: 3, notes: 'Top!' },
      });
      const marked = JSON.parse(
        (markRes.content as Array<{ type: string; text: string }>)[0].text
      );
      expect(marked.status).toBe('saved');
      expect(marked.total_completed_in_account).toBe(2);
    } finally {
      await acctClient.close();
      await acctServer.close();
    }
  });
});
