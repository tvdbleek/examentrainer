import http from 'node:http';

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import { createExamentrainerMcpServer } from './createExamentrainerMcpServer';

function parseArgs(argv: string[]): { httpMode: boolean; port: number } {
  const httpMode = argv.includes('--http');
  let port = 3100;
  const portIndex = argv.indexOf('--port');
  if (portIndex !== -1 && argv[portIndex + 1]) {
    const parsed = Number(argv[portIndex + 1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
      port = parsed;
    }
  }
  return { httpMode, port };
}

async function startStdio(): Promise<void> {
  const server = createExamentrainerMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function startHttp(port: number): Promise<void> {
  const httpServer = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Accept, Mcp-Session-Id'
    );

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    if (url.pathname !== '/mcp') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          name: 'vwo-examentrainer-mcp',
          status: 'ok',
          mcp_endpoint: `http://localhost:${port}/mcp`,
        })
      );
      return;
    }

    const server = createExamentrainerMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'MCP request failed',
          })
        );
      }
    }
  });

  httpServer.listen(port, '127.0.0.1', () => {
    console.error(
      `VWO Examentrainer MCP Server (Streamable HTTP) listening on http://127.0.0.1:${port}/mcp`
    );
  });
}

async function main(): Promise<void> {
  const { httpMode, port } = parseArgs(process.argv.slice(2));
  if (httpMode) {
    await startHttp(port);
  } else {
    await startStdio();
  }
}

main().catch((err) => {
  console.error('Fatal MCP server error:', err);
  process.exit(1);
});
