// Unsigned upload — same approach as the React frontend.
// No API key or secret needed, just cloud_name + upload_preset.
const CLOUD_NAME   = 'djt3vedth';
const UPLOAD_PRESET = 'Javeed';
const UPLOAD_URL   = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;

/**
 * Upload a base64-encoded image to Cloudinary using unsigned upload.
 * Returns the secure HTTPS URL of the uploaded image.
 *
 * @param {string} base64Image - Raw base64 string or data URI
 * @returns {Promise<string>} Cloudinary secure URL
 */
export async function uploadImageToCloudinary(base64Image) {
  // Ensure it is a proper data URI
  const dataUri = base64Image.startsWith('data:')
    ? base64Image
    : `data:image/jpeg;base64,${base64Image}`;

  const body = new FormData();
  body.append('file', dataUri);
  body.append('upload_preset', UPLOAD_PRESET);

  const res = await fetch(UPLOAD_URL, { method: 'POST', body });

  if (!res.ok) {
    throw new Error(`Cloudinary upload failed: ${res.status}`);
  }

  const data = await res.json();

  if (!data.secure_url) {
    throw new Error('Cloudinary did not return a URL.');
  }

  return data.secure_url;
}
