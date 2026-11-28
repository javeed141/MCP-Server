# CIVIQ MCP: list_my_issues

This small MCP server reads the signed-in citizen's reports through the existing CIVIQ `GET /api/user/issues` API. It does not access MongoDB directly.

## Run locally

The MCP server uses the deployed CIVIQ API at `https://civiq.onrender.com` by default. Run:

```bash
cd mcp-server
npm install
npm run dev
```

The local MCP endpoint is `http://127.0.0.1:8787/mcp`. Set `CIVIQ_API_URL=http://127.0.0.1:8000` if you want to use a local CIVIQ backend.

For deployment, set the service root directory to `mcp-server`, build with `npm ci`, and start with `npm start`. The server uses the host's `PORT` variable and listens on `0.0.0.0` when `PORT` is set. You can override the bind address with `MCP_HOST`. Set `CIVIQ_API_URL` if it differs from the default. `GET /health` is a public health check; `/mcp` is the MCP endpoint.

For a local MCP client that supports HTTP headers, configure the endpoint with `Authorization: Bearer <your CIVIQ user JWT>`. The server removes `Bearer ` before calling the current CIVIQ API because that API expects the raw JWT. The `list_my_issues` tool has no arguments; the user is identified solely by the header.

Do not put a JWT in a chat prompt or tool argument. This prototype has no OAuth discovery or account-linking flow, so deploying it alone does **not** make private CIVIQ tools usable in the ChatGPT app. A ChatGPT custom MCP connection for private user data needs an OAuth authorization server and protected-resource metadata. After that flow, ChatGPT sends the issued access token in the HTTP Authorization header; the MCP server verifies it and resolves the CIVIQ user before calling the backend.

## Connecting AI clients

- **ChatGPT app:** Implement OAuth account linking first. Then open ChatGPT Plugins, add a custom MCP server, enter `https://YOUR-MCP-HOST/mcp`, choose OAuth, and install the plugin. A normal CIVIQ JWT pasted into a chat message cannot authenticate the connection.
- **Gemini CLI or another client that supports custom HTTP headers:** For a single-user local test, configure `https://YOUR-MCP-HOST/mcp` as a Streamable HTTP MCP server and send `Authorization: Bearer YOUR_CIVIQ_USER_JWT`. For example, Gemini CLI supports `httpUrl` plus `headers` in its `mcpServers` settings. Keep this token in private configuration, never in a repository. Each user needs their own token.
- **Your own OpenAI API application:** Its remote MCP tool can set `server_url` to the deployed `/mcp` URL and pass the user's token in the tool's `authorization` field on each request. The application, not the model prompt, supplies the token.

The MCP tool itself has no token argument. The AI client sends a credential in the HTTP header, and this server forwards the current CIVIQ JWT to the existing backend. The current CIVIQ JWT is a prototype credential; it has no expiry, audience, scopes, or OAuth linking flow.
