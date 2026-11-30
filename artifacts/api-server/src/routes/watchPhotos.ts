import { randomUUID } from "node:crypto";
import { Router, type IRouter, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middlewares/requireAdmin";
import { preparePhotoFiles } from "../lib/photoProcessing";
import { cleanupUnusedWatchPhotos } from "../lib/watchPhotoCleanup";
import {
  getWatchPhotoObjectPath,
  getWatchPhotoPublicUrl,
  getWatchPhotoStorage,
  SUBMISSION_PENDING_PHOTO_PATH_PATTERN,
  SUBMISSION_PHOTOS_BUCKET,
  WATCH_PHOTOS_BUCKET,
} from "../lib/watchPhotoStorage";

const router: IRouter = Router();
const maxPhotos = 8;
const maxSubmissionPhotos = 5;
const maxPhotoBytes = 5 * 1024 * 1024;
const allowedContentTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const submissionPhotoLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many photo uploads. Please try again later." },
});

class UnsupportedPhotoError extends Error {}

const photoParser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxPhotoBytes,
    files: maxPhotos,
    fields: 0,
    parts: maxPhotos,
  },
  fileFilter(_req, file, callback) {
    if (!allowedContentTypes.has(file.mimetype)) {
      callback(new UnsupportedPhotoError("Only JPEG, PNG, and WebP photos are allowed."));
      return;
    }
    callback(null, true);
  },
});
const submissionPhotoParser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxPhotoBytes,
    files: maxSubmissionPhotos,
    fields: 1,
    parts: maxSubmissionPhotos + 1,
  },
  fileFilter(_req, file, callback) {
    if (!allowedContentTypes.has(file.mimetype)) {
      callback(new UnsupportedPhotoError("Only JPEG, PNG, and WebP photos are allowed."));
      return;
    }
    callback(null, true);
  },
});

function isCleanupBody(value: unknown): value is { imagePaths: string[] } {
  if (typeof value !== "object" || value === null || !("imagePaths" in value)) {
    return false;
  }
  const imagePaths = value.imagePaths;
  return (
    Array.isArray(imagePaths) &&
    imagePaths.length > 0 &&
    imagePaths.length <= maxPhotos &&
    imagePaths.every((path: unknown) => typeof path === "string" && path.length <= 500)
  );
}

const parsePhotoFiles: RequestHandler = (req, res, next) => {
  photoParser.array("photos", maxPhotos)(req, res, (error) => {
    if (error === undefined || error === null) {
      next();
      return;
    }

    if (typeof error === "string") {
      next(error);
      return;
    }
    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      res.status(status).json({
        error:
          status === 413
            ? "Each photo must be 5 MB or smaller."
            : "Upload no more than 8 photos.",
      });
      return;
    }
    if (error instanceof UnsupportedPhotoError) {
      res.status(400).json({ error: error.message });
      return;
    }
    next(error);
  });
};

function getPhotoFiles(req: Express.Request): Express.Multer.File[] {
  return Array.isArray(req.files) ? req.files : [];
}

const parseSubmissionPhotoFiles: RequestHandler = (req, res, next) => {
  submissionPhotoParser.array("photos", maxSubmissionPhotos)(req, res, (error) => {
    if (error === undefined || error === null) {
      next();
      return;
    }
    if (typeof error === "string") {
      next(error);
      return;
    }
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      res.status(tooLarge ? 413 : 400).json({
        error: tooLarge
          ? "Each photo must be 5 MB or smaller."
          : "Upload no more than 5 photos.",
      });
      return;
    }
    if (error instanceof UnsupportedPhotoError) {
      res.status(400).json({ error: error.message });
      return;
    }
    next(error);
  });
};

async function removeUploadedObjects(objectPaths: string[]): Promise<boolean> {
  if (!objectPaths.length) return true;
  const { error } = await getWatchPhotoStorage()
    .from(WATCH_PHOTOS_BUCKET)
    .remove(objectPaths);
  if (error) {
    logger.error({ err: error, count: objectPaths.length }, "Unable to clean up uploaded watch photos");
    return false;
  }
  return true;
}

router.post(
  "/watch-submission-photos",
  submissionPhotoLimiter,
  parseSubmissionPhotoFiles,
  async (req, res): Promise<void> => {
    if (typeof req.body?.website === "string" && req.body.website.trim()) {
      res.status(400).json({ error: "Invalid photo upload." });
      return;
    }
    const files = getPhotoFiles(req);
    if (files.length === 0) {
      res.status(400).json({ error: "Select at least one photo." });
      return;
    }

    let prepared: Buffer[];
    try {
      prepared = await preparePhotoFiles(files);
    } catch (error) {
      logger.warn({ err: error }, "Rejected an invalid customer submission photo");
      res.status(400).json({ error: "One or more selected files are not valid images." });
      return;
    }

    const today = new Date();
    const datePath = `${today.getUTCFullYear()}/${String(today.getUTCMonth() + 1).padStart(2, "0")}/${String(today.getUTCDate()).padStart(2, "0")}`;
    const uploadedPaths: string[] = [];
    try {
      const storage = getWatchPhotoStorage();
      for (const buffer of prepared) {
        const path = `pending/${datePath}/${randomUUID()}.webp`;
        if (!SUBMISSION_PENDING_PHOTO_PATH_PATTERN.test(path)) {
          throw new Error("Generated an invalid customer photo path.");
        }
        const { error } = await storage.from(SUBMISSION_PHOTOS_BUCKET).upload(path, buffer, {
          cacheControl: "3600",
          contentType: "image/webp",
          upsert: false,
        });
        if (error) throw error;
        uploadedPaths.push(path);
      }
    } catch (error) {
      logger.error({ err: error, uploadedCount: uploadedPaths.length }, "Unable to upload customer submission photos");
      try {
        const { error: cleanupError } = await getWatchPhotoStorage()
          .from(SUBMISSION_PHOTOS_BUCKET)
          .remove(uploadedPaths);
        if (cleanupError) throw cleanupError;
      } catch (cleanupError) {
        logger.error({ err: cleanupError }, "Unable to clean up a failed customer photo upload");
        res.status(503).json({ error: "Photo upload failed and temporary files may require cleanup." });
        return;
      }
      res.status(503).json({ error: "Photo storage is temporarily unavailable. Please try again." });
      return;
    }

    res.status(201).json({ imagePaths: uploadedPaths });
  },
);

router.post(
  "/admin/watch-photos",
  requireAdmin,
  parsePhotoFiles,
  async (req, res): Promise<void> => {
    const files = getPhotoFiles(req);
    if (files.length === 0) {
      res.status(400).json({ error: "Select at least one photo." });
      return;
    }

    try {
      const prepared = await preparePhotoFiles(files);
      const uploadedPaths: string[] = [];
      try {
        const storage = getWatchPhotoStorage();
        for (const buffer of prepared) {
          const objectPath = `watches/${randomUUID()}.webp`;
          const { error } = await storage.from(WATCH_PHOTOS_BUCKET).upload(objectPath, buffer, {
            cacheControl: "31536000",
            contentType: "image/webp",
            upsert: false,
          });
          if (error) throw error;
          uploadedPaths.push(objectPath);
        }
      } catch (error) {
        logger.error({ err: error, uploadedCount: uploadedPaths.length }, "Unable to upload watch photos");
        try {
          const cleaned = await removeUploadedObjects(uploadedPaths);
          if (!cleaned) {
            res.status(503).json({ error: "Photo upload failed and some temporary files may require cleanup." });
            return;
          }
        } catch (cleanupError) {
          logger.error({ err: cleanupError }, "Unable to clean up a failed watch photo upload");
          res.status(503).json({ error: "Photo upload failed and some temporary files may require cleanup." });
          return;
        }
        res.status(503).json({ error: "Photo storage is temporarily unavailable. Please try again." });
        return;
      }

      res.status(201).json({
        imagePaths: uploadedPaths.map(getWatchPhotoPublicUrl),
      });
    } catch (error) {
      logger.warn({ err: error }, "Rejected an invalid watch photo");
      res.status(400).json({ error: error instanceof Error ? error.message : "One or more selected files are not valid images." });
    }
  },
);

router.delete("/admin/watch-photos", requireAdmin, async (req, res): Promise<void> => {
  const body: unknown = req.body;
  if (!isCleanupBody(body)) {
    res.status(400).json({ error: "Invalid photo cleanup request." });
    return;
  }
  const { imagePaths } = body;

  const parsedPaths = imagePaths.map((imagePath) => getWatchPhotoObjectPath(imagePath));
  if (parsedPaths.some((path) => path === undefined)) {
    res.status(400).json({ error: "Only managed watch photos can be removed." });
    return;
  }

  const cleanup = await cleanupUnusedWatchPhotos(imagePaths);
  if (cleanup.failed.length) {
    res.status(503).json({
      error: "Photo cleanup failed. Please try again.",
      deleted: cleanup.deleted,
      failed: cleanup.failed,
      retained: cleanup.retained,
    });
    return;
  }
  if (cleanup.retained.length) {
    res.status(409).json({
      error: "A photo still referenced by a record cannot be removed.",
      deleted: cleanup.deleted,
      retained: cleanup.retained,
    });
    return;
  }
  res.json({ deleted: cleanup.deleted });
});

export default router;
