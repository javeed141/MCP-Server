import { config } from './config.js';
import { BackendError, validateAccessToken } from './backend.js';

// Locate the public document that tells an AI client where OAuth sign-in lives.
export function getMetadataUrl(resourceUrl) {
  return new URL('/.well-known/oauth-protected-resource/mcp', resourceUrl).href;
}

// Describe CIVIQ's protected MCP resource for clients such as ChatGPT.
export function createOAuthMetadata(resourceUrl, issuer) {
  return {
    resource: resourceUrl,
    authorization_servers: [issuer],
    scopes_supported: config.scopes,
    bearer_methods_supported: ['header'],
    resource_name: 'CIVIQ',
  };
}

// Tell the client where to reconnect, or which missing permission to request.
export function createAuthChallenge(resourceUrl, status = 401) {
  const error = status === 403 ? 'insufficient_scope' : 'invalid_token';
  const scope = config.scopes.join(' ');
  return `Bearer resource_metadata="${getMetadataUrl(resourceUrl)}", scope="${scope}", error="${error}"`;
}

// Build middleware that validates the token before any MCP request is handled.
export function createAuthenticationMiddleware(baseUrl, resourceUrl) {
  // The backend is the authority; a token's shape alone never grants access.
  return async function authenticateRequest(req, res, next) {
    res.setHeader('Cache-Control', 'no-store');
    const match = /^Bearer (civiq_at_[A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization || '');

    try {
      if (!match) throw new BackendError(401);
      const grantedScopes = await validateAccessToken(match[1], baseUrl, resourceUrl);
      req.civiqAccessToken = match[1];
      req.civiqScopes = grantedScopes;
      next();
    } catch (error) {
      const status = [401, 403].includes(error.status) ? error.status : 503;
      const errorCodes = {
        401: 'invalid_token',
        403: 'insufficient_scope',
        503: 'temporarily_unavailable',
      };

      if (status !== 503) {
        res.setHeader('WWW-Authenticate', createAuthChallenge(resourceUrl, status));
      }
      res.status(status).json({ error: errorCodes[status] });
    }
  };
}
