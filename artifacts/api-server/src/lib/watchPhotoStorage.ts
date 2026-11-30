import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const WATCH_PHOTOS_BUCKET = "watch-photos";
export const WATCH_PHOTO_PATH_PATTERN = /^watches\/[0-9a-f-]{36}\.webp$/;
export const SUBMISSION_PHOTOS_BUCKET = "watch-submission-photos";
export const SUBMISSION_PENDING_PHOTO_PATH_PATTERN =
  /^pending\/\d{4}\/\d{2}\/\d{2}\/[0-9a-f-]{36}\.webp$/;
export const SUBMISSION_SAVED_PHOTO_PATH_PATTERN =
  /^submissions\/[0-9a-f-]{36}\/[0-4]\.webp$/;

let storageClient: SupabaseClient | undefined;

function getSupabaseUrl(): URL {
  const configuredUrl = process.env.SUPABASE_URL?.trim();
  if (!configuredUrl) {
    throw new Error("Supabase Storage is not configured.");
  }

  const url = new URL(configuredUrl);
  if (url.protocol !== "https:") {
    throw new Error("Supabase Storage must use HTTPS.");
  }
  return url;
}

export function getWatchPhotoStorage(): SupabaseClient["storage"] {
  if (!storageClient) {
    const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
    if (!secretKey) {
      throw new Error("Supabase Storage is not configured.");
    }

    storageClient = createClient(getSupabaseUrl().origin, secretKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
  }
  return storageClient.storage;
}

export function getWatchPhotoPublicUrl(objectPath: string): string {
  if (!WATCH_PHOTO_PATH_PATTERN.test(objectPath)) {
    throw new Error("Invalid watch photo path.");
  }
  const baseUrl = getSupabaseUrl().origin;
  return `${baseUrl}/storage/v1/object/public/${WATCH_PHOTOS_BUCKET}/${objectPath}`;
}

export function getWatchPhotoObjectPath(reference: string): string | undefined {
  let url: URL;
  try {
    url = new URL(reference);
  } catch {
    return undefined;
  }

  const baseUrl = getSupabaseUrl();
  const objectPrefix = `/storage/v1/object/public/${WATCH_PHOTOS_BUCKET}/`;
  if (
    url.origin !== baseUrl.origin ||
    !url.pathname.startsWith(objectPrefix) ||
    url.search ||
    url.hash
  ) {
    return undefined;
  }

  let objectPath: string;
  try {
    objectPath = decodeURIComponent(url.pathname.slice(objectPrefix.length));
  } catch {
    return undefined;
  }
  return WATCH_PHOTO_PATH_PATTERN.test(objectPath) ? objectPath : undefined;
}

export function normalizeWatchPhotoReferences(
  references: string[] | undefined,
  existingReferences: string[] = [],
): string[] | undefined {
  if (references === undefined) return undefined;

  return references.map((reference) => {
    const objectPath = getWatchPhotoObjectPath(reference);
    if (objectPath) return getWatchPhotoPublicUrl(objectPath);
    if (existingReferences.includes(reference)) return reference;
    throw new Error("Watch photos must be uploaded to the managed photo bucket.");
  });
}
