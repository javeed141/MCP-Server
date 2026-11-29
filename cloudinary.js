// Unsigned upload — same approach as the React frontend.
// No API key or secret needed, just cloud_name + upload_preset.
const CLOUD_NAME    = 'djt3vedth';
const UPLOAD_PRESET = 'Javeed';
const UPLOAD_URL    = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;

/**
 * Download an image from OpenAI's temporary download_url and upload it to Cloudinary.
 * Returns the permanent Cloudinary HTTPS URL.
 *
 * @param {string} downloadUrl - Temporary file URL from openai/fileParams
 * @param {string} [fileName]  - Original file name
 * @param {string} [mimeType]  - Original MIME type
 * @returns {Promise<string>} Cloudinary secure URL
 */
export async function uploadImageFromUrl(downloadUrl, fileName = 'issue.jpg', mimeType = 'image/jpeg') {
  const fileRes = await fetch(downloadUrl, { signal: AbortSignal.timeout(15000) });
  if (!fileRes.ok) {
    throw new Error(`Failed to download image: ${fileRes.status}`);
  }

  const buffer = await fileRes.arrayBuffer();
  const blob   = new Blob([buffer], { type: fileRes.headers.get('content-type') || mimeType });

  const body = new FormData();
  body.append('file', blob, fileName);
  body.append('upload_preset', UPLOAD_PRESET);

  const res = await fetch(UPLOAD_URL, { method: 'POST', body, signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    throw new Error(`Cloudinary upload failed: ${res.status}`);
  }

  const data = await res.json();
  if (!data.secure_url) {
    throw new Error('Cloudinary did not return a URL.');
  }

  return data.secure_url;
}
