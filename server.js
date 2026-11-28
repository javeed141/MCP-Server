import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';

const host = process.env.PORT ? '0.0.0.0' : '127.0.0.1';
const port = Number(process.env.PORT || 8787);
const scopes = ['issues:read'];

class BackendError extends Error {
  constructor(status) {
    super(status === 401 ? 'Reconnect your CIVIQ account.' : status === 403
      ? 'CIVIQ permission issues:read is required.' : 'CIVIQ could not be reached. Please try again.');
    this.status = status;
  }
}

function metadataUrl(resourceUrl) {
  return new URL('/.well-known/oauth-protected-resource/mcp', resourceUrl).href;
}

function challenge(resourceUrl, status = 401) {
  return `Bearer resource_metadata="${metadataUrl(resourceUrl)}", scope="issues:read", error="${status === 403 ? 'insufficient_scope' : 'invalid_token'}"`;
}

async function backendRequest(path, accessToken, baseUrl, resourceUrl, method = 'GET') {
  let response;
  try {
    response = await fetch(new URL(path, baseUrl), {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, 'X-MCP-Resource': resourceUrl },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  } catch { throw new BackendError(503); }
  if (!response.ok) throw new BackendError([401, 403].includes(response.status) ? response.status : 503);
  const data = await response.json().catch(() => null);
  if (!data) throw new BackendError(503);
  return data;
}

export async function fetchMyIssues(accessToken, baseUrl = config.apiUrl, resourceUrl = config.resourceUrl) {
  const result = await backendRequest('/oauth/mcp/issues', accessToken, baseUrl, resourceUrl);
  if (result.ok !== true || !Array.isArray(result.issues)) throw new BackendError(503);
  return result.issues.map((issue) => ({
    id: String(issue.id), title: issue.title ?? '', category: issue.category ?? '',
    description: issue.description ?? '', address: issue.address ?? '',
    status: issue.status ?? '', createdAt: issue.createdAt ?? null,
  }));
}

function createServer(accessToken, baseUrl, resourceUrl) {
  const server = new McpServer({ name: 'civiq', version: '0.2.0' });
  server.registerTool('list_my_issues', {
    description: 'List the signed-in CIVIQ citizen’s submitted issues and their current status.',
    inputSchema: {},
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { securitySchemes: [{ type: 'oauth2', scopes }] },
  }, async () => {
    try {
      const issues = await fetchMyIssues(accessToken, baseUrl, resourceUrl);
      return { content: [{ type: 'text', text: JSON.stringify({ issues }) }] };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: error.message }],
        ...([401, 403].includes(error.status) ? {
          _meta: { 'mcp/www_authenticate': [challenge(resourceUrl, error.status)] },
        } : {}),
      };
    }
  });
  return server;
}

export function createApp(baseUrl = config.apiUrl, resourceUrl = config.resourceUrl, issuer = config.issuer) {
  const app = createMcpExpressApp({
    host, allowedHosts: [new URL(resourceUrl).hostname, '127.0.0.1', 'localhost'],
  });
  app.get('/health', (_req, res) => res.json({ ok: true, service: 'civiq-mcp' }));
  app.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], (_req, res) => {
    res.json({ resource: resourceUrl, authorization_servers: [issuer],
      scopes_supported: scopes, bearer_methods_supported: ['header'], resource_name: 'CIVIQ' });
  });

  // Validate at the HTTP boundary on every MCP request. Login JWTs are no longer
  // accepted. The backend checks the token hash, citizen, expiry, scope,
  // resource audience, registered client, and revocation state in its database.
  app.use('/mcp', async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const match = /^Bearer (civiq_at_[A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization || '');
    try {
      if (!match) throw new BackendError(401);
      const result = await backendRequest('/oauth/mcp/validate', match[1], baseUrl, resourceUrl, 'POST');
      if (result.active !== true || result.resource !== resourceUrl || result.scope !== 'issues:read') throw new BackendError(401);
      req.civiqAccessToken = match[1];
      next();
    } catch (error) {
      const status = [401, 403].includes(error.status) ? error.status : 503;
      if (status !== 503) res.setHeader('WWW-Authenticate', challenge(resourceUrl, status));
      res.status(status).json({ error: status === 401 ? 'invalid_token' : status === 403 ? 'insufficient_scope' : 'temporarily_unavailable' });
    }
  });

  app.post('/mcp', async (req, res) => {
    const server = createServer(req.civiqAccessToken, baseUrl, resourceUrl);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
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
    res.status(error.type === 'entity.parse.failed' ? 400 : 500).json({ error: 'Invalid MCP request.' });
  });
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  const listener = createApp().listen(port, host);
  listener.once('listening', () => console.log(`CIVIQ MCP listening on http://${host}:${port}/mcp`));
  listener.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Stop the other MCP server first.` : `Could not start MCP server (${error.code}).`);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => listener.close());
}
