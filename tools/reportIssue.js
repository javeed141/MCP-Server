import { z } from 'zod';
import { uploadImageFromUrl } from '../cloudinary.js';
import { submitIssue } from '../backend.js';
import { createAuthChallenge } from '../auth.js';

// Run the full flow: download from OpenAI file URL → upload to Cloudinary → submit issue.
async function reportIssue(input, accessToken, baseUrl, resourceUrl) {
  try {
    let photoUrl = null;
    if (input.photo?.download_url) {
      try {
        photoUrl = await uploadImageFromUrl(
          input.photo.download_url,
          input.photo.file_name,
          input.photo.mime_type,
        );
      } catch (uploadError) {
        console.error('Photo upload failed:', uploadError.message);
        // Issue is still submitted — just without a photo.
      }
    }

    const issue = await submitIssue(
      {
        title:        input.title,
        category:     input.category,
        description:  input.description,
        address:      input.address,
        latitude:     input.latitude  ?? '',
        longitude:    input.longitude ?? '',
        photo:        photoUrl,
        is_anonymous: input.is_anonymous ?? false,
      },
      accessToken,
      baseUrl,
      resourceUrl,
    );

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          ok: true,
          issue,
          photoUploaded: Boolean(photoUrl),
          photoUrl,
        }),
      }],
    };
  } catch (error) {
    const result = {
      isError: true,
      content: [{ type: 'text', text: error.message }],
    };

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
      'category (Roads, Water, Electricity, Garbage, Drainage, or Other), and description from the image, ' +
      'and pass the uploaded image in the photo field. ' +
      'Ask the user only for the address/location if they have not already provided it.',

    inputSchema: {
      title:       z.string().describe('Short title of the issue, e.g. "Broken streetlight on MG Road"'),
      category:    z.string().describe('Category: Roads, Water, Electricity, Garbage, Drainage, or Other'),
      description: z.string().describe('Detailed description of the problem'),
      address:     z.string().describe('Street address, area, or landmark where the issue is located'),
      latitude:    z.string().optional().describe('GPS latitude (optional)'),
      longitude:   z.string().optional().describe('GPS longitude (optional)'),
      photo: z.object({
        download_url: z.string(),
        file_id:      z.string(),
        mime_type:    z.string().optional(),
        file_name:    z.string().optional(),
      }).optional().describe('Photo uploaded by the user in chat.'),
      is_anonymous: z.boolean().optional().describe('Set true to hide the reporter name. Defaults to false.'),
    },

    annotations: {
      readOnlyHint:    false,
      destructiveHint: false,
      openWorldHint:   false,
    },

    _meta: {
      securitySchemes: [{ type: 'oauth2', scopes: ['issues:write'] }],
      'openai/fileParams': ['photo'],
    },
  }, (input) => reportIssue(input, accessToken, baseUrl, resourceUrl));
}
