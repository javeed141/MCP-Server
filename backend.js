import { config } from './config.js';

// Carries a safe error message and HTTP status without exposing backend data.
export class BackendError extends Error {
  // Pick the message that the caller can safely show to the user.
  constructor(status) {
    let message = 'CIVIQ could not be reached. Please try again.';
    if (status === 401) message = 'Reconnect your CIVIQ account.';
    if (status === 403) message = 'Your CIVIQ connection is missing the required permission. Reconnect your account.';
    super(message);
    this.status = status;
  }
}

// Call the OAuth gateway with the citizen's access token and MCP resource URL.
// Redirects are rejected so credentials cannot be forwarded to another host.
async function requestBackend(path, accessToken, baseUrl, resourceUrl, method = 'GET') {
  let response;

  try {
    response = await fetch(new URL(path, baseUrl), {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-MCP-Resource': resourceUrl,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
  } catch {
    throw new BackendError(503);
  }

  if (!response.ok) {
    const status = [401, 403].includes(response.status) ? response.status : 503;
    throw new BackendError(status);
  }

  const data = await response.json().catch(() => null);
  if (!data) throw new BackendError(503);
  return data;
}

// Ask CIVIQ to verify the token's expiry, scope, resource, citizen and revocation.
export async function validateAccessToken(accessToken, baseUrl, resourceUrl) {
  const result = await requestBackend('/oauth/mcp/validate', accessToken, baseUrl, resourceUrl, 'POST');
  if (result.active !== true || result.resource !== resourceUrl || typeof result.scope !== 'string') {
    throw new BackendError(401);
  }
  const grantedScopes = result.scope.split(/\s+/).filter(Boolean);
  if (!grantedScopes.some((scope) => config.scopes.includes(scope))) throw new BackendError(403);
  return grantedScopes;
}

// Submit a new civic issue on behalf of the signed-in citizen.
export async function submitIssue(issueData, accessToken, baseUrl = config.apiUrl, resourceUrl = config.resourceUrl) {
  let response;

  try {
    response = await fetch(new URL('/oauth/mcp/issues', baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        Authorization:   `Bearer ${accessToken}`,
        'X-MCP-Resource': resourceUrl,
      },
      body: JSON.stringify(issueData),
      redirect: 'error',
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    });
  } catch {
    throw new BackendError(503);
  }

  if (!response.ok) {
    const status = [401, 403].includes(response.status) ? response.status : 503;
    throw new BackendError(status);
  }

  const data = await response.json().catch(() => null);
  if (!data || !data.ok) throw new BackendError(503);
  return data;
}

// Fetch only the signed-in citizen's issues and keep the fields exposed by MCP.
export async function fetchMyIssues(accessToken, baseUrl = config.apiUrl, resourceUrl = config.resourceUrl) {
  const result = await requestBackend('/oauth/mcp/issues', accessToken, baseUrl, resourceUrl);

  if (result.ok !== true || !Array.isArray(result.issues)) {
    throw new BackendError(503);
  }

  return result.issues.map((issue) => ({
    id: String(issue.id),
    title: issue.title ?? '',
    category: issue.category ?? '',
    description: issue.description ?? '',
    address: issue.address ?? '',
    photo: issue.photo ?? null,
    status: issue.status ?? '',
    createdAt: issue.createdAt ?? null,
  }));
}
