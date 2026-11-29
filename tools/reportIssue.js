import { z } from 'zod';
import { uploadImageToCloudinary } from '../cloudinary.js';
import { submitIssue } from '../backend.js';
import { createAuthChallenge } from '../auth.js';

// Run the full flow: upload photo → submit issue to CIVIQ backend.
async function reportIssue(input, accessToken, baseUrl, resourceUrl) {
  try {
    // Step 1: Upload photo to Cloudinary if provided.
    // If Cloudinary env vars are missing or upload fails, continue without photo.
    let photoUrl = null;
    if (input.photo_base64) {
      // Reject file paths like /mnt/... that ChatGPT sometimes sends by mistake.
      const looksLikePath = input.photo_base64.startsWith('/') || input.photo_base64.startsWith('http');
      if (looksLikePath) {
        console.error('photo_base64 looks like a file path, not base64 — skipping upload.');
      } else {
        try {
          photoUrl = await uploadImageToCloudinary(input.photo_base64);
        } catch (uploadError) {
          console.error('Cloudinary upload failed:', uploadError.message);
          // Issue is still submitted — just without a photo.
        }
      }
    }

    // Step 2: Send the issue data (with the Cloudinary URL) to the CIVIQ backend.
    const issue = await submitIssue(
      {
        title:       input.title,
        category:    input.category,
        description: input.description,
        address:     input.address,
        latitude:    input.latitude  ?? '',
        longitude:   input.longitude ?? '',
        photo:       photoUrl,          // Cloudinary URL or null
        is_anonymous: input.is_anonymous ?? false,
      },
      accessToken,
      baseUrl,
      resourceUrl,
    );

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ ok: true, issue }),
      }],
    };
  } catch (error) {
    const result = {
      isError: true,
      content: [{ type: 'text', text: error.message }],
    };

    // Let the client know it needs to re-authenticate if the token expired.
    if ([401, 403].includes(error.status)) {
      result._meta = {
        'mcp/www_authenticate': [createAuthChallenge(resourceUrl, error.status)],
      };
    }
    return result;
  }
}

// Register the tool on the MCP server instance.
export function registerReportIssueTool(server, accessToken, baseUrl, resourceUrl) {
  server.registerTool('report_issue', {
    description:
      'Report a new civic issue to CIVIQ on behalf of the citizen. ' +
      'If the user shares a photo, use your vision to determine the title, ' +
      'category (Roads, Water, Electricity, Garbage, Drainage, or Other), and description from the image. ' +
      'IMPORTANT: encode the image as a Base64 string and pass it in photo_base64. ' +
      'Do NOT pass a file path, URL, or /mnt/... path — only raw Base64 bytes are accepted. ' +
      'Ask the user only for the address if they have not already provided it.',

    inputSchema: {
      title:        z.string().describe('Short title of the issue, e.g. "Broken streetlight on MG Road"'),
      category:     z.string().describe('Category: Roads, Water, Electricity, Garbage, Drainage, or Other'),
      description:  z.string().describe('Detailed description of the problem'),
      address:      z.string().describe('Street address or landmark where the issue is located'),
      latitude:     z.string().optional().describe('GPS latitude (optional)'),
      longitude:    z.string().optional().describe('GPS longitude (optional)'),
      photo_base64: z.string().optional().describe(
        'Base64-encoded image of the issue. If the user uploads a photo in the chat, include it here.'
      ),
      is_anonymous: z.boolean().optional().describe('Set true to hide the reporter name. Defaults to false.'),
    },

    annotations: {
      readOnlyHint:    false,
      destructiveHint: false,
      openWorldHint:   false,
    },

    _meta: {
      securitySchemes: [{ type: 'oauth2', scopes: ['issues:write'] }],
    },
  }, (input) => reportIssue(input, accessToken, baseUrl, resourceUrl));
}
