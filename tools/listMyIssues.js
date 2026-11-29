import { config } from '../config.js';
import { fetchMyIssues } from '../backend.js';
import { createAuthChallenge } from '../auth.js';

// Run the issue lookup and format its result for the MCP client.
async function listMyIssues(accessToken, baseUrl, resourceUrl) {
  try {
    const issues = await fetchMyIssues(accessToken, baseUrl, resourceUrl);
    return {
      content: [{ type: 'text', text: JSON.stringify({ issues }) }],
    };
  } catch (error) {
    const result = {
      isError: true,
      content: [{ type: 'text', text: error.message }],
    };

    // The token may expire after HTTP authentication but before this lookup.
    if ([401, 403].includes(error.status)) {
      result._meta = {
        'mcp/www_authenticate': [createAuthChallenge(resourceUrl, error.status)],
      };
    }
    return result;
  }
}

// Publish the tool's description, permissions and handler to an MCP server.
export function registerListMyIssuesTool(server, accessToken, baseUrl, resourceUrl) {
  server.registerTool('list_my_issues', {
    description: 'List the signed-in CIVIQ citizen’s submitted issues, current status, and photo URLs. The photo field is null when no image is attached.',
    inputSchema: {},
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
    _meta: {
      securitySchemes: [{ type: 'oauth2', scopes: config.scopes }],
    },
  }, () => listMyIssues(accessToken, baseUrl, resourceUrl));
}
