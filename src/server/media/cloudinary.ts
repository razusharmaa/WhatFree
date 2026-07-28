import crypto from "crypto";
import { v2 as cloudinary } from "cloudinary";
import { getAppConfig } from "@/server/config/app-config";

// Configure the Cloudinary SDK from the runtime config (DB or env), then hand
// back the client. Called per request — config is cheap (cached).
export async function getCloudinary() {
  const cfg = await getAppConfig();
  cloudinary.config({
    cloud_name: cfg.cloudinaryCloudName,
    api_key: cfg.cloudinaryApiKey,
    api_secret: cfg.cloudinaryApiSecret,
    secure: true,
  });
  return cloudinary;
}

/**
 * Upload an image buffer to Cloudinary and return the hosted URL.
 *
 * `dedupe` names the asset after a hash of its own bytes, so uploading the same
 * photo again resolves to the SAME asset instead of storing another copy —
 * which matters for catalog images that get reused across products and resent
 * into many chats. `overwrite: false` makes the repeat upload a no-op that
 * simply returns the existing URL.
 */
export async function uploadImage(
  buffer: Buffer,
  folder = "whatsapp",
  opts: { dedupe?: boolean } = {},
): Promise<string> {
  const cld = await getCloudinary();
  const publicId = opts.dedupe ? crypto.createHash("sha1").update(buffer).digest("hex") : "";
  return new Promise((resolve, reject) => {
    cld.uploader
      .upload_stream(
        {
          folder,
          resource_type: "image",
          ...(publicId ? { public_id: publicId, overwrite: false, unique_filename: false } : {}),
        },
        (err, res) => {
          if (err || !res) return reject(err || new Error("upload failed"));
          resolve(res.secure_url);
        },
      )
      .end(buffer);
  });
}

// Extract the Cloudinary public_id from a secure URL, e.g.
// https://res.cloudinary.com/x/image/upload/v123/whatsapp-outbound/abc.jpg
// -> "whatsapp-outbound/abc". Returns "" for non-Cloudinary urls.
export function publicIdFromUrl(url: string): string {
  if (!url || !url.includes("res.cloudinary.com")) return "";
  const m = url.match(/\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-zA-Z0-9]+)?$/);
  return m?.[1] || "";
}

/** Delete an image from Cloudinary by public_id (best-effort). */
export async function destroyImage(publicId: string): Promise<void> {
  if (!publicId) return;
  try {
    const cld = await getCloudinary();
    await cld.uploader.destroy(publicId, { resource_type: "image" });
  } catch {
    /* best-effort — never block the DB delete */
  }
}

export { cloudinary };
