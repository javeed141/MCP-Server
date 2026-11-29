import { v2 as cloudinary } from 'cloudinary';

// Configure once using environment variables.
// Add these to your Render environment:
//   CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Upload a base64-encoded image string to Cloudinary.
 * Returns the secure HTTPS URL of the uploaded image.
 *
 * @param {string} base64Image - Raw base64 string (no "data:..." prefix needed)
 * @returns {Promise<string>} Cloudinary secure URL
 */
export async function uploadImageToCloudinary(base64Image) {
  // Cloudinary accepts a data URI directly.
  const dataUri = base64Image.startsWith('data:')
    ? base64Image
    : `data:image/jpeg;base64,${base64Image}`;

  const result = await cloudinary.uploader.upload(dataUri, {
    folder: 'civiq-issues',
  });

  return result.secure_url;
}
