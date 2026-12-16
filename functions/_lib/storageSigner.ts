/**
 * Server-side Supabase Storage Signer & Magic-Byte / SHA-256 Verifier (S3 & Upload Defense).
 *
 * Security Invariants:
 *  - `source-kyc-private` NEVER has public URLs; Owner downloads use 60-second signed URLs ONLY.
 *  - Server independently verifies true image magic bytes (JPEG/PNG/WebP) and size limits,
 *    rejecting SVG, HTML, PDF, or disguised script payloads.
 *  - Server computes SHA-256 of NID image file bytes directly (never trusting client hashes,
 *    and never storing or hashing the citizen's NID number).
 */
import type { Config } from "./env";
import { HttpError } from "./http";
import { supabaseServiceHeaders } from "./supabase";

export const KYC_PRIVATE_BUCKET = "source-kyc-private";
export const QC_PRIVATE_BUCKET = "order-qc-private";
export const COMPLAINTS_PRIVATE_BUCKET = "order-complaints-private";
export const QR_PROOFS_PRIVATE_BUCKET = "order-qr-proofs-private";
export const PUBLIC_MEDIA_BUCKET = "site-media";

export const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function extensionForMime(mime: string): "jpg" | "png" | "webp" | null {
  switch (mime.toLowerCase().trim()) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return null;
  }
}

/** Verifies magic bytes of JPEG, PNG, or WebP images. Returns detected MIME or null. */
export function detectImageMagicMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length < 12) return null;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Validates an object path is strictly scoped to `<prefix>/<scopeId>/<filename>` without traversal. */
export function assertScopedObjectPath(path: string, prefix: string, scopeId: string): string {
  const clean = path.trim().replace(/^\/+/, "");
  const expectedPrefix = `${prefix}/${scopeId}/`;
  if (
    !clean.startsWith(expectedPrefix) ||
    clean.includes("..") ||
    clean.includes("\\") ||
    !/^[a-z0-9/_-]+\.(jpg|png|webp)$/i.test(clean)
  ) {
    throw new HttpError(400, "invalid_storage_path", "Invalid storage object path");
  }
  return clean;
}

/** Creates a short-lived signed upload URL for a single exact path using service_role. */
export async function createSignedUploadUrl(
  cfg: Config,
  bucket: string,
  objectPath: string
): Promise<{ signedUrl: string; token: string; path: string }> {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(
    `${cfg.supabaseUrl}/storage/v1/object/upload/sign/${encodeURIComponent(bucket)}/${encodedPath}`,
    {
      method: "POST",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(8_000),
    }
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`[storageSigner] upload/sign failed (${res.status}):`, text.slice(0, 200));
    throw new HttpError(502, "storage_error", "Could not initialize secure file upload");
  }

  const data = (await res.json()) as { url?: string; token?: string };
  if (!data.url) {
    throw new HttpError(502, "storage_error", "Invalid signed upload response");
  }

  const signedUrl = data.url.startsWith("http")
    ? data.url
    : `${cfg.supabaseUrl}/storage/v1${data.url.startsWith("/") ? data.url : `/${data.url}`}`;

  let token = data.token ?? "";
  if (!token) {
    try {
      token = new URL(signedUrl).searchParams.get("token") ?? "";
    } catch {
      token = "";
    }
  }

  return { signedUrl, token, path: objectPath };
}

/** Creates an expiring download URL (strictly 60s for NID vault). */
export async function createSignedDownloadUrl(
  cfg: Config,
  bucket: string,
  objectPath: string,
  expiresInSeconds = 60
): Promise<string> {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(
    `${cfg.supabaseUrl}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${encodedPath}`,
    {
      method: "POST",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
      signal: AbortSignal.timeout(8_000),
    }
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`[storageSigner] object/sign failed (${res.status}):`, text.slice(0, 200));
    throw new HttpError(502, "storage_error", "Could not generate signed document URL");
  }

  const data = (await res.json()) as { signedURL?: string; signedUrl?: string };
  const raw = data.signedURL || data.signedUrl;
  if (!raw) throw new HttpError(502, "storage_error", "Invalid signed download URL response");
  return raw.startsWith("http")
    ? raw
    : `${cfg.supabaseUrl}/storage/v1${raw.startsWith("/") ? raw : `/${raw}`}`;
}

/** Physically removes objects from a Supabase Storage bucket (used on NID purge or invalid upload cleanup). */
export async function deleteStorageObjects(
  cfg: Config,
  bucket: string,
  paths: string[]
): Promise<boolean> {
  const clean = paths.map((p) => p.trim()).filter(Boolean);
  if (clean.length === 0) return true;
  try {
    const res = await fetch(`${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}`, {
      method: "DELETE",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ prefixes: clean }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error(`[storageSigner] delete failed (${res.status}) on ${bucket}:`, txt.slice(0, 180));
      return false;
    }
    return true;
  } catch (err) {
    console.error("[storageSigner] delete error:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Streams an uploaded object via service_role with a strict running byte cap (preventing
 * Worker OOM on oversized objects), enforces real image magic bytes (deleting rejected
 * files immediately), and returns the server-computed SHA-256 hex digest.
 */
export async function verifyUploadedImageAndHash(
  cfg: Config,
  bucket: string,
  objectPath: string,
  maxBytes: number
): Promise<{ sha256: string; mime: string; sizeBytes: number }> {
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(
    `${cfg.supabaseUrl}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodedPath}`,
    {
      method: "GET",
      headers: supabaseServiceHeaders(cfg.serviceRoleKey),
      signal: AbortSignal.timeout(10_000),
    }
  );

  if (!res.ok) {
    throw new HttpError(400, "missing_upload", "Uploaded image file could not be verified. Please re-upload.");
  }

  const contentLengthHeader = res.headers.get("Content-Length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => {});
      await deleteStorageObjects(cfg, bucket, [objectPath]);
      throw new HttpError(400, "file_too_large", "Uploaded image exceeds the maximum allowed file size.");
    }
  }

  let bytes: Uint8Array;
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          await deleteStorageObjects(cfg, bucket, [objectPath]);
          throw new HttpError(400, "file_too_large", "Uploaded image exceeds the maximum allowed file size.");
        }
        chunks.push(value);
      }
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    const buffer = await res.arrayBuffer();
    bytes = new Uint8Array(buffer);
    if (bytes.byteLength > maxBytes) {
      await deleteStorageObjects(cfg, bucket, [objectPath]);
      throw new HttpError(400, "file_too_large", "Uploaded image exceeds the maximum allowed file size.");
    }
  }

  if (bytes.byteLength === 0) {
    await deleteStorageObjects(cfg, bucket, [objectPath]);
    throw new HttpError(400, "file_too_large", "Uploaded image is empty.");
  }

  const detectedMime = detectImageMagicMime(bytes);
  if (!detectedMime) {
    await deleteStorageObjects(cfg, bucket, [objectPath]);
    throw new HttpError(400, "invalid_image_file", "Only valid JPG, PNG, or WebP images are permitted.");
  }

  const sha256 = await sha256Hex(bytes);
  return { sha256, mime: detectedMime, sizeBytes: bytes.byteLength };
}
