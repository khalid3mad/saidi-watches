import { sql } from "drizzle-orm";
import { db, watchSubmissionsTable, watchesTable } from "@workspace/db";
import { logger } from "./logger";
import {
  getWatchPhotoObjectPath,
  getWatchPhotoStorage,
  WATCH_PHOTOS_BUCKET,
} from "./watchPhotoStorage";

export type WatchPhotoCleanupResult = {
  deleted: string[];
  failed: string[];
  retained: string[];
};

export async function cleanupUnusedWatchPhotos(
  imagePaths: string[],
): Promise<WatchPhotoCleanupResult> {
  const managedPaths = [...new Set(imagePaths)].flatMap((imagePath) => {
    const objectPath = getWatchPhotoObjectPath(imagePath);
    return objectPath ? [{ imagePath, objectPath }] : [];
  });
  if (!managedPaths.length) return { deleted: [], failed: [], retained: [] };

  const photoArray = sql`ARRAY[${sql.join(
    managedPaths.map(({ imagePath }) => sql`${imagePath}`),
    sql`, `,
  )}]::text[]`;
  const [watchReferences, submissionReferences] = await Promise.all([
    db
      .select({ imagePaths: watchesTable.imagePaths })
      .from(watchesTable)
      .where(sql`${watchesTable.imagePaths} && ${photoArray}`),
    db
      .select({ imagePaths: watchSubmissionsTable.imagePaths })
      .from(watchSubmissionsTable)
      .where(sql`${watchSubmissionsTable.imagePaths} && ${photoArray}`),
  ]);
  const referencedPaths = new Set([
    ...watchReferences.flatMap((row) => row.imagePaths),
    ...submissionReferences.flatMap((row) => row.imagePaths),
  ]);
  const retained = managedPaths
    .filter(({ imagePath }) => referencedPaths.has(imagePath))
    .map(({ imagePath }) => imagePath);
  const removablePaths = managedPaths.filter(
    ({ imagePath }) => !referencedPaths.has(imagePath),
  );
  if (!removablePaths.length) return { deleted: [], failed: [], retained };

  try {
    const { error } = await getWatchPhotoStorage()
      .from(WATCH_PHOTOS_BUCKET)
      .remove(removablePaths.map(({ objectPath }) => objectPath));
    if (error) throw error;
    return {
      deleted: removablePaths.map(({ imagePath }) => imagePath),
      failed: [],
      retained,
    };
  } catch (error) {
    logger.error(
      { err: error, count: removablePaths.length },
      "Unable to clean up unused watch photos",
    );
    return {
      deleted: [],
      failed: removablePaths.map(({ imagePath }) => imagePath),
      retained,
    };
  }
}
