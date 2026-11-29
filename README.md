# CIVIQ MCP server

Provides one read-only tool: `list_my_issues`. It calls the CIVIQ API and returns the caller's issues. Authentication is validated by the existing CIVIQ backend.

## Where the code lives

```text
mcp-server/
├── config.js              Public URLs, port, scopes and server settings
├── server.js              Starts and stops the HTTP listener
├── app.js                 Health, discovery and MCP routes
├── auth.js                OAuth metadata, challenges and request authentication
├── backend.js             Calls CIVIQ and selects the issue fields
├── tools/
│   └── listMyIssues.js     Registers and runs the list_my_issues tool
└── server.test.js          Integration test with a mock backend
```

Read the code in this order: `server.js` → `app.js` → `auth.js` → `tools/listMyIssues.js` → `backend.js`. Each function has a comment explaining its job.

When ChatGPT calls `/mcp`, `auth.js` first asks the backend to validate the access token. The SDK then runs the selected tool. `listMyIssues.js` asks `backend.js` for the citizen's issues and returns them as MCP text content. Photo URLs are included in `photo`; missing photos are `null`. Health and discovery endpoints do not require a token.

To add another tool, create a module under `tools/` and register it inside `createMcpServer` in `app.js`. Put any new CIVIQ API calls in `backend.js`. Keep URLs and shared settings in `config.js`.

## Run locally

```bash
npm ci
npm run dev
```

Endpoint: `http://127.0.0.1:8787/mcp`. Run these commands from the `mcp-server` directory.

## Deploy

| Setting | Value |
| --- | --- |
| Root directory | Leave blank for the separate MCP repository; use `mcp-server` only when deploying from the parent CiviQ repository |
| Node version | 22 or newer |
| Build command | `npm ci` |
| Start command | `npm start` |
| Health check | `/health` |
| URL environment variables | None required |

The backend URL is hardcoded to `https://civiq-1-um57.onrender.com` in `config.js`. Render supplies `PORT` automatically; the server uses it and binds to `0.0.0.0`. Locally it listens at `127.0.0.1:8787`. No `.env` file is needed. Each user's OAuth access token comes from the request header.

The citizen frontend is `https://civiqconnectbypj.vercel.app/`, the admin frontend is `https://civiq-admin.vercel.app/`, and the Python chatbot is `https://chatbot-krmn.onrender.com/`. This tool only calls the Node backend; these other services are not required to list issues. To use a local Node backend, change `apiUrl` in `config.js` to `http://localhost:8000`.

After deployment, `GET https://YOUR-MCP-HOST/health` returns `{ "ok": true, "service": "civiq-mcp" }`. The MCP endpoint is `POST https://YOUR-MCP-HOST/mcp`; opening it without an access token returns 401 with OAuth discovery information.

## Authentication and clients

After OAuth sign-in and consent, the client sends the issued opaque access token through its private HTTP headers:

```text
Authorization: Bearer <CIVIQ_OAUTH_ACCESS_TOKEN>
```

The tool has no arguments. The backend OAuth gateway verifies the token's hash, expiry, resource, scope, revocation and citizen account, then returns that citizen's reports. Login JWTs are no longer accepted by MCP. Never put a token in a chat prompt or repository.

The deployed resource URL is `https://mcp-server-wk9d.onrender.com/mcp`. Discovery metadata is at `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-protected-resource`. The issuer is `https://civiq-1-um57.onrender.com`; its discovery document is at `/.well-known/oauth-authorization-server`.

Deploy the backend and citizen frontend as well as this service. In ChatGPT add the MCP URL with OAuth and predefined client ID `civiq-chatgpt`, authentication method `none`, and no client secret. The backend registers the stable ChatGPT callback; compare it with the callback shown by your connection and register that exact URL if it differs. Sign in and approve access when prompted. See `server/OAUTH.md` for the full flow. Dynamic registration, refresh tokens, and OpenID Connect are not implemented.

MCP returns a discovery challenge for missing, invalid or expired tokens. It returns 503 if the backend cannot validate a token; validation never falls back to accepting a login JWT.

## Postman

POST to `/mcp` with these headers. Disable duplicate Accept and Content-Type rows.

```text
Content-Type: application/json
Accept: application/json, text/event-stream
Mcp-Protocol-Version: 2025-11-25
Authorization: Bearer <CIVIQ_OAUTH_ACCESS_TOKEN>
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

Run `npm test`. The integration test uses a mock OAuth gateway to check discovery, token enforcement, the MCP tool, and authentication challenges. Backend tests cover the OAuth flow and report ownership. Local tests do not replace a live ChatGPT sign-in test after deployment.
