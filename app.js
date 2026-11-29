import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { config } from './config.js';
import { createAuthenticationMiddleware, createOAuthMetadata } from './auth.js';
import { registerListMyIssuesTool } from './tools/listMyIssues.js';
import { registerReportIssueTool }  from './tools/reportIssue.js';

// Create a fresh MCP server for this request so tokens are never shared between users.
function createMcpServer(accessToken, baseUrl, resourceUrl, grantedScopes) {
  const server = new McpServer({ name: config.serverName, version: config.serverVersion });
  if (grantedScopes.includes('issues:read')) {
    registerListMyIssuesTool(server, accessToken, baseUrl, resourceUrl);
  }
  if (grantedScopes.includes('issues:write')) {
    registerReportIssueTool(server, accessToken, baseUrl, resourceUrl);
  }
  return server;
}

// Prepare the HTTP handler with the backend and resource URLs it should use.
function createMcpRequestHandler(baseUrl, resourceUrl) {
  // Give one authenticated request to the SDK and release its resources afterward.
  return async function handleMcpRequest(req, res) {
    const server = createMcpServer(req.civiqAccessToken, baseUrl, resourceUrl, req.civiqScopes);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      // Log the real error so it shows up in Render logs for debugging.
      console.error('MCP request failed:', error?.message ?? error);
      if (!res.headersSent) res.status(500).json({ error: 'MCP request failed.' });
    } finally {
      await transport.close();
      await server.close();
    }
  };
}

// Create the Express routes. Optional URLs let tests use a local mock backend.
export function createApp(baseUrl = config.apiUrl, resourceUrl = config.resourceUrl, issuer = config.issuer) {
  const app = createMcpExpressApp({
    host: config.host,
    allowedHosts: [new URL(resourceUrl).hostname, '127.0.0.1', 'localhost'],
  });

  // Health and discovery are public so clients can start OAuth without a token.
  app.get('/health', (_req, res) => res.json({ ok: true, service: 'civiq-mcp' }));
  app.get([
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/mcp',
  ], (_req, res) => res.json(createOAuthMetadata(resourceUrl, issuer)));

  // Every MCP request passes authentication before reaching the SDK.
  app.use('/mcp', createAuthenticationMiddleware(baseUrl, resourceUrl));
  app.post('/mcp', createMcpRequestHandler(baseUrl, resourceUrl));
  app.get('/mcp', (_req, res) => res.sendStatus(405));
  app.delete('/mcp', (_req, res) => res.sendStatus(405));
  app.use(handleRequestError);
  return app;
}

// Return a short error without exposing request bodies, tokens or stack traces.
function handleRequestError(error, _req, res, _next) {
  const status = error.type === 'entity.parse.failed' ? 400 : 500;
  res.status(status).json({ error: 'Invalid MCP request.' });
}
