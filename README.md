# CIVIQ MCP server

Provides one read-only tool: `list_my_issues`. It calls the CIVIQ API and returns the caller's issues. Authentication is validated by the existing CIVIQ backend.

## Run locally

```bash
npm ci
npm run dev
```

Endpoint: `http://127.0.0.1:8787/mcp`. Run these commands from the `mcp-server` directory.

## Deploy

| Setting | Value |
| --- | --- |
| Root directory | `mcp-server` relative to the CiviQ repository |
| Node version | 22 or newer |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check | `/health` |
| URL environment variables | None required |

The backend URL is hardcoded to `https://civiq.onrender.com` in `server.js`. Render supplies `PORT` automatically; the server uses it and binds to `0.0.0.0`. Locally it listens at `127.0.0.1:8787`. No `.env` file is needed. Each user's JWT comes from the request header.

The citizen frontend is `https://civiqconnectbypj.vercel.app/`, the admin frontend is `https://civiq-admin.vercel.app/`, and the Python chatbot is `https://chatbot-krmn.onrender.com/`. This tool only calls the Node backend; these other services are not required to list issues. To use a local Node backend, change `apiUrl` in `server.js` to `http://localhost:8000`.

After deployment, `GET https://YOUR-MCP-HOST/health` returns `{ "ok": true, "service": "civiq-mcp" }`. The MCP endpoint is `POST https://YOUR-MCP-HOST/mcp`; opening it in a browser returns 405 because browsers use GET.

## Authentication and clients

Send each user's CIVIQ JWT through the client's private HTTP header configuration:

```text
Authorization: Bearer <CIVIQ_USER_JWT>
```

The tool has no arguments. The server forwards that request's token to CIVIQ, which validates it and fetches the user's issues. It returns selected issue fields and omits reporter email fields. Never put a token in the chat prompt or commit it to a repository.

This version works with clients that support custom HTTP headers, such as Postman and Gemini CLI. **ChatGPT account linking is not implemented.** ChatGPT still needs an OAuth sign-in and consent flow, discovery metadata, access token issuance, and MCP token verification. Deploying this service alone does not complete that connection.

## Postman

POST to `/mcp` with these headers. Disable duplicate Accept and Content-Type rows.

```text
Content-Type: application/json
Accept: application/json, text/event-stream
Mcp-Protocol-Version: 2025-11-25
Authorization: Bearer <CIVIQ_USER_JWT>
```

First send this raw JSON body:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2025-11-25",
    "capabilities": {},
    "clientInfo": { "name": "postman", "version": "1.0.0" }
  }
}
```

Then send this body to the same URL with the same headers:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": { "name": "list_my_issues", "arguments": {} }
}
```

## Verify

Run `npm test`. The integration test uses a mock CIVIQ API to check the MCP connection, token forwarding, and returned fields.
