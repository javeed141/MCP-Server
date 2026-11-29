// Public deployment URLs. Keep resourceUrl identical to server/config/oauth.js.
export const config = {
  apiUrl: 'https://civiq-1-um57.onrender.com',
  issuer: 'https://civiq-1-um57.onrender.com',
  resourceUrl: 'https://mcp-server-wk9d.onrender.com/mcp',
  serverName: 'civiq',
  serverVersion: '0.2.0',
  scopes: ['issues:read', 'issues:write'],
  requestTimeoutMs: 15000,
  // Render supplies PORT. Local development uses port 8787.
  host: process.env.PORT ? '0.0.0.0' : '127.0.0.1',
  port: Number(process.env.PORT || 8787),
};
