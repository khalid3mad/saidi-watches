import { getWatchPhotoStorage, SUBMISSION_PHOTOS_BUCKET, SUBMISSION_PENDING_PHOTO_PATH_PATTERN } from "./watchPhotoStorage";

const retentionMs = 24 * 60 * 60 * 1000;
const pageSize = 100;

async function listDirectory(path: string, depth: number, expiredPaths: string[], cutoff: number): Promise<void> {
  let offset = 0;
  for (;;) {
    const { data, error } = await getWatchPhotoStorage()
      .from(SUBMISSION_PHOTOS_BUCKET)
      .list(path, { limit: pageSize, offset });
    if (error) throw error;

    for (const entry of data) {
      const entryPath = `${path}/${entry.name}`;
      if (depth < 3 && entry.id === null) {
        const validFolder = depth === 0
          ? /^\d{4}$/.test(entry.name)
          : depth === 1
            ? /^(0[1-9]|1[0-2])$/.test(entry.name)
            : /^(0[1-9]|[12]\d|3[01])$/.test(entry.name);
        if (validFolder) await listDirectory(entryPath, depth + 1, expiredPaths, cutoff);
      } else if (
        depth === 3 &&
        entry.id !== null &&
        SUBMISSION_PENDING_PHOTO_PATH_PATTERN.test(entryPath) &&
        entry.created_at &&
        Date.parse(entry.created_at) < cutoff
      ) {
        expiredPaths.push(entryPath);
      }
    }

    if (data.length < pageSize) return;
    offset += data.length;
  }
}

export async function cleanupAbandonedSubmissionPhotos(): Promise<number> {
  const expiredPaths: string[] = [];
  await listDirectory("pending", 0, expiredPaths, Date.now() - retentionMs);
  if (!expiredPaths.length) return 0;

  const { error } = await getWatchPhotoStorage()
    .from(SUBMISSION_PHOTOS_BUCKET)
    .remove(expiredPaths);
  if (error) throw error;
  return expiredPaths.length;
}
