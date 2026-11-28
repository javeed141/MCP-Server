import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

test('list_my_issues uses the caller JWT and returns only that user’s issues', async () => {
  const api = createServer((req, res) => {
    assert.equal(req.url, '/api/user/issues');
    assert.equal(req.headers.authorization, 'test-user-jwt');
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, issues: [
      { _id: 'issue-1', title: 'Pothole', status: 'pending', reporter_email: 'private@example.com' },
    ] }));
  }).listen(0, '127.0.0.1');
  await once(api, 'listening');
  const testApiUrl = `http://127.0.0.1:${api.address().port}`;

  const { createApp } = await import('./server.js');
  const mcp = createApp(testApiUrl).listen(0, '127.0.0.1');
  await once(mcp, 'listening');
  const url = new URL(`http://127.0.0.1:${mcp.address().port}/mcp`);
  const client = new Client({ name: 'civiq-test', version: '1.0.0' });

  try {
    const denied = await fetch(url, { method: 'POST' });
    assert.equal(denied.status, 401);

    await client.connect(new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { authorization: 'Bearer test-user-jwt' } },
    }));
    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map((tool) => tool.name), ['list_my_issues']);

    const result = await client.callTool({ name: 'list_my_issues', arguments: {} });
    assert.equal(result.isError, undefined);
    const data = JSON.parse(result.content[0].text);
    assert.equal(data.issues[0].title, 'Pothole');
    assert.equal(data.issues[0].status, 'pending');
    assert.equal(data.issues[0].reporter_email, undefined);
  } finally {
    await client.close();
    await new Promise((resolve) => mcp.close(resolve));
    await new Promise((resolve) => api.close(resolve));
  }
});
