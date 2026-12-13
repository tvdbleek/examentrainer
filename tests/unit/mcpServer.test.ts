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

  it('registers all 6 exam tools and 2 tutor prompts', async () => {
    const tools = await client.listTools();
    const toolNames = tools.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      'calculate_cvte_grade',
      'generate_practice_exam',
      'get_question_detail',
      'list_exams',
      'list_subjects_and_topics',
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

    expect(data.total_exams_loaded).toBeGreaterThanOrEqual(8);
    expect(data.subjects).toHaveLength(8);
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
});
