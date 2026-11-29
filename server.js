import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { createApp } from './app.js';

// Preserve existing imports while keeping their implementations in focused files.
export { createApp } from './app.js';
export { fetchMyIssues } from './backend.js';

// Start the HTTP listener. Render supplies PORT; local development uses 8787.
export function startServer() {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }

  const listener = createApp().listen(config.port, config.host);

  // Announce readiness only after the port has successfully opened.
  listener.once('listening', () => {
    console.log(`CIVIQ MCP listening on http://${config.host}:${config.port}/mcp`);
  });

  // Show a useful startup error without printing sensitive request information.
  listener.on('error', (error) => {
    const message = error.code === 'EADDRINUSE'
      ? `Port ${config.port} is already in use. Stop the other MCP server first.`
      : `Could not start MCP server (${error.code}).`;
    console.error(message);
    process.exitCode = 1;
  });

  // Release the listener when the process is stopped or Render redeploys it.
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => listener.close());
  }
  return listener;
}

// Importing this file from a test must not launch an extra server.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
