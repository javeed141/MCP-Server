# Connect CIVIQ MCP to ChatGPT

## Connection settings

| Setting | Value |
| --- | --- |
| Name | `CIVIQ` |
| MCP Server URL | `https://mcp-server-wk9d.onrender.com/mcp` |
| Authentication | `OAuth` |
| Client setup | Predefined / Manual |
| Client ID | `civiq-chatgpt` |
| Client secret | Leave empty |
| Token authentication method | `none` |
| Scopes | `issues:read issues:write` |

The Client ID is `civiq-chatgpt`. Do not enter a discovery URL in that field.

## Manual OAuth endpoints

If ChatGPT asks you to enter the endpoints manually, use:

```text
Authorization URL:
https://civiq-1-um57.onrender.com/oauth/authorize

Token URL:
https://civiq-1-um57.onrender.com/oauth/token
```

## Setup steps

1. Publish and deploy the latest Node backend, citizen frontend, and MCP server. The MCP server is a separate Git repository.
2. Open ChatGPT's **Plugins** page and choose **Add custom MCP server**.
3. Enter the MCP Server URL above, including `/mcp`, and choose **OAuth**.
4. Open **Advanced OAuth settings**, choose predefined/manual client setup, and enter the settings from the table.
5. Compare ChatGPT's displayed callback URL with `redirectUris` in the backend's `server/config/oauth.js`. Register that exact URL if it differs. The currently configured callback is `https://chatgpt.com/connector_platform_oauth_redirect`.
6. Review the connection notice, create the plugin, and install it if prompted.
7. Connect your CIVIQ account. Sign in on the citizen frontend if needed, review the requested permissions, and choose **Allow access**.
8. Return to ChatGPT, select CIVIQ in the conversation, and test with:

   > Use CIVIQ to show my reported issues, their status, and photo links.

ChatGPT receives an OAuth access token automatically. Never paste a JWT or access token into a chat message or this file.

## Discovery checks

Both URLs should return JSON:

```text
MCP resource discovery:
https://mcp-server-wk9d.onrender.com/.well-known/oauth-protected-resource/mcp

OAuth authorization server discovery:
https://civiq-1-um57.onrender.com/.well-known/oauth-authorization-server
```

## Troubleshooting

| Problem | Action |
| --- | --- |
| Couldn't discover OAuth settings | Check both discovery URLs. A 404 indicates a missing route or outdated deployment. |
| Unknown client_id | Set the Client ID to `civiq-chatgpt` and start a fresh connection attempt. |
| Unregistered redirect_uri | Add ChatGPT's exact callback URL to the backend allowlist. |
| Connection link missing or invalid | Start a new connection from ChatGPT instead of opening `/connect-chatgpt` directly. |
| invalid_token or reauthentication required | Deploy the latest scope fixes, then reconnect the CIVIQ account. |
| Missing report permission | Request `issues:write` in addition to `issues:read`, then reconnect and approve the permissions. |

Opening the MCP URL without authentication can return 401. That is expected; the discovery documents must remain publicly readable.

## Official references

- [Add a custom MCP server to ChatGPT](https://developers.openai.com/api/docs/guides/custom-mcp-server)
- [OAuth authentication for MCP](https://developers.openai.com/plugins/build/auth)
