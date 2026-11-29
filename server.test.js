import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from './server.js';

const resource = 'https://mcp-server-wk9d.onrender.com/mcp';
const issuer = 'https://civiq.onrender.com';
const accessToken = `civiq_at_${'A'.repeat(43)}`;

test('OAuth discovery and protected MCP calls use scoped access tokens', async () => {
  let validationStatus = 200;
  let issuesStatus = 200;
  let grantedScope = 'issues:read';
  let backendCalls = 0;
  const api = createServer((req, res) => {
    backendCalls++;
    assert.equal(req.headers.authorization, `Bearer ${accessToken}`);
    assert.equal(req.headers['x-mcp-resource'], resource);
    res.setHeader('content-type', 'application/json');
    if (req.url === '/oauth/mcp/validate') {
      assert.equal(req.method, 'POST');
      res.statusCode = validationStatus;
      res.end(JSON.stringify({ active: true, resource, scope: grantedScope }));
    } else {
      assert.equal(req.url, '/oauth/mcp/issues');
      res.statusCode = issuesStatus;
      res.end(JSON.stringify({ ok: true, issues: [
        { id: 'issue-1', title: 'Pothole', status: 'pending', photo: 'https://res.cloudinary.com/civiq/image/upload/issue.jpg', reporter_email: 'private@example.com' },
        { id: 'issue-2', title: 'Streetlight', status: 'pending' },
      ] }));
    }
  }).listen(0, '127.0.0.1');
  await once(api, 'listening');
  const mcp = createApp(`http://127.0.0.1:${api.address().port}`, resource, issuer).listen(0, '127.0.0.1');
  await once(mcp, 'listening');
  const origin = `http://127.0.0.1:${mcp.address().port}`;
  const url = new URL('/mcp', origin);
  const client = new Client({ name: 'civiq-test', version: '1.0.0' });
  try {
    for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
      const response = await fetch(new URL(path, origin));
      const metadata = await response.json();
      assert.equal(metadata.resource, resource);
      assert.deepEqual(metadata.authorization_servers, [issuer]);
      assert.deepEqual(metadata.scopes_supported, ['issues:read', 'issues:write']);
    }
    for (const authorization of ['', 'Bearer old-login-jwt']) {
      const denied = await fetch(url, { method: 'POST', headers: { authorization } });
      assert.equal(denied.status, 401);
      assert.match(denied.headers.get('www-authenticate'), /resource_metadata="https:\/\/mcp-server-wk9d.onrender.com\/\.well-known\/oauth-protected-resource\/mcp"/);
    }
    assert.equal(backendCalls, 0);
    await client.connect(new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { authorization: `Bearer ${accessToken}` } },
    }));
    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map((tool) => tool.name), ['list_my_issues']);
    assert.deepEqual(tools.tools[0]._meta.securitySchemes, [{ type: 'oauth2', scopes: ['issues:read'] }]);
    const result = await client.callTool({ name: 'list_my_issues', arguments: {} });
    const data = JSON.parse(result.content[0].text);
    assert.equal(data.issues[0].title, 'Pothole');
    assert.equal(data.issues[0].reporter_email, undefined);
    assert.equal(data.issues[0].photo, 'https://res.cloudinary.com/civiq/image/upload/issue.jpg');
    assert.equal(data.issues[1].photo, null);

    for (const scope of ['issues:read issues:write', 'issues:write issues:read']) {
      grantedScope = scope;
      const available = await client.listTools();
      assert.deepEqual(available.tools.map((tool) => tool.name).sort(), ['list_my_issues', 'report_issue']);
      assert.deepEqual(available.tools.find((tool) => tool.name === 'report_issue')._meta.securitySchemes,
        [{ type: 'oauth2', scopes: ['issues:write'] }]);
    }
    grantedScope = 'issues:write';
    assert.deepEqual((await client.listTools()).tools.map((tool) => tool.name), ['report_issue']);
    grantedScope = '';
    const noScope = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${accessToken}` } });
    assert.equal(noScope.status, 403);
    grantedScope = 'issues:read';

    issuesStatus = 401; // Token expires between HTTP validation and tool execution.
    const expired = await client.callTool({ name: 'list_my_issues', arguments: {} });
    assert.equal(expired.isError, true);
    assert.match(expired._meta['mcp/www_authenticate'][0], /invalid_token/);
    for (const status of [401, 403, 503]) {
      validationStatus = status;
      const response = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${accessToken}` } });
      assert.equal(response.status, status);
      if (status === 403) assert.match(response.headers.get('www-authenticate'), /insufficient_scope/);
    }
  } finally {
    await client.close();
    await new Promise((resolve) => mcp.close(resolve));
    await new Promise((resolve) => api.close(resolve));
  }
});
