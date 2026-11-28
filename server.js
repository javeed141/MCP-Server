import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { pathToFileURL } from 'node:url';

// Use the deployed Node backend. For a local backend, change this to http://localhost:8000.
const apiUrl = 'https://civiq.onrender.com';
const host = process.env.PORT ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.PORT || 8787);

// CIVIQ validates the caller's JWT and restricts the query to that user's issues.
export async function fetchMyIssues(userJwt, baseUrl = apiUrl) {
  let response;
  try {
    response = await fetch(new URL('/api/user/issues', baseUrl), {
      headers: { authorization: userJwt }, // The existing API expects a raw JWT.
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('CIVIQ could not be reached. Please try again.');
  }

  if (!response.ok) {
    throw new Error(response.status === 401 ? 'Sign in to CIVIQ again.' : 'Could not load CIVIQ issues.');
  }

  const result = await response.json().catch(() => null);
  if (result?.ok !== true || !Array.isArray(result.issues)) {
    throw new Error('CIVIQ returned an invalid issue list.');
  }

  return result.issues.map((issue) => ({
    id: String(issue._id),
    title: issue.title ?? '',
    category: issue.category ?? '',
    description: issue.description ?? '',
    address: issue.address ?? '',
    status: issue.status ?? '',
    createdAt: issue.createdAt ?? null,
  }));
}

function createServer(userJwt, baseUrl) {
  const server = new McpServer({ name: 'civiq', version: '0.1.0' });

  server.registerTool('list_my_issues', {
    description: 'List the signed-in CIVIQ citizen’s submitted issues and their current status.',
    inputSchema: {},
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, async () => {
    try {
      const issues = await fetchMyIssues(userJwt, baseUrl);
      return {
        content: [{ type: 'text', text: JSON.stringify({ issues }) }],
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: error.message }],
      };
    }
  });

  return server;
}

export function createApp(baseUrl = apiUrl) {
  const app = createMcpExpressApp({ host });

  app.get('/health', (_req, res) => res.json({ ok: true, service: 'civiq-mcp' }));

  app.post('/mcp', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '');
    if (!match) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="civiq"');
      return res.status(401).json({ error: 'A CIVIQ user JWT is required in the Authorization: Bearer header.' });
    }

    const server = createServer(match[1], baseUrl);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('MCP request failed.');
      if (!res.headersSent) res.status(500).json({ error: 'MCP request failed.' });
    } finally {
      await transport.close();
      await server.close();
    }
  });

  app.get('/mcp', (_req, res) => res.sendStatus(405));
  app.delete('/mcp', (_req, res) => res.sendStatus(405));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    res.status(500).json({ error: 'MCP request failed.' });
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }
  const backendUrl = new URL(apiUrl);
  if (!['http:', 'https:'].includes(backendUrl.protocol) || backendUrl.username || backendUrl.password) {
    throw new Error('The backend URL must be an HTTP or HTTPS URL without credentials.');
  }
  const listener = createApp().listen(port, host, () => {
    console.log(`CIVIQ MCP listening on http://${host}:${port}/mcp`);
  });
  listener.on('error', (error) => {
    console.error(`Could not start MCP server (${error.code}).`);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => listener.close());
  }
}
 
