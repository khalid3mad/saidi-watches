import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import rateLimit from "express-rate-limit";
import { desc, eq } from "drizzle-orm";
import {
  CreateWatchSubmissionBody,
  CreateWatchSubmissionResponse,
  GetAdminWatchSubmissionParams,
  GetAdminWatchSubmissionResponse,
  GetAdminWatchSubmissionsQueryParams,
  GetAdminWatchSubmissionsResponse,
  UpdateAdminWatchSubmissionBody,
  UpdateAdminWatchSubmissionParams,
  UpdateAdminWatchSubmissionResponse,
} from "@workspace/api-zod";
import { db, watchSubmissionsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import {
  getWatchPhotoStorage,
  SUBMISSION_PHOTOS_BUCKET,
  SUBMISSION_PENDING_PHOTO_PATH_PATTERN,
  SUBMISSION_SAVED_PHOTO_PATH_PATTERN,
} from "../lib/watchPhotoStorage";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

const submissionLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many submissions. Please try again later." },
});
const customerPhotoMaxCount = 5;

function isPendingSubmissionPhotoPath(value: string): boolean {
  return SUBMISSION_PENDING_PHOTO_PATH_PATTERN.test(value);
}

function toApiSubmission(row: typeof watchSubmissionsTable.$inferSelect) {
  return {
    id: row.id,
    reference: row.reference,
    fullName: row.fullName,
    whatsapp: row.whatsapp,
watchLocation: row.watchLocation,
    brand: row.brand,
    model: row.model,
    condition: row.condition,
    working: row.working,
    hasBoxAndPapers: row.hasBoxAndPapers,
    expectedPrice: row.expectedPrice === null ? null : Number(row.expectedPrice),
expectedCurrency: row.expectedCurrency,
    description: row.description,
    imagePaths: row.imagePaths,
    consent: row.consent,
    status: row.status,
    internalNotes: row.internalNotes,
    purchaseOffer: row.purchaseOffer === null ? null : Number(row.purchaseOffer),
    createdAt: row.createdAt,
  };
}

function westernDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .trim();
}

router.post(
  "/watch-submissions",
  submissionLimiter,
  async (req, res): Promise<void> => {
    const parsed = CreateWatchSubmissionBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
   if (parsed.data.website) {
  res.status(400).json({ error: "Invalid submission." });
  return;
}

const whatsapp = westernDigits(parsed.data.whatsapp);

if (!/^\+(962|966|1|971|965|974|973|968|20|964|961|970|963|967|90|98)[1-9][0-9]{5,13}$/.test(whatsapp) || whatsapp.length > 16) {
  res.status(400).json({
    error: "Please enter a valid international WhatsApp number."
  });
  return;
}
    const pendingPhotoPaths = parsed.data.imagePaths ?? [];

if (pendingPhotoPaths.length === 0) {
  res.status(400).json({
    error: "Please upload at least one watch photo."
  });
  return;
}
    if (
      pendingPhotoPaths.length > customerPhotoMaxCount ||
      new Set(pendingPhotoPaths).size !== pendingPhotoPaths.length ||
      pendingPhotoPaths.some((path) => !isPendingSubmissionPhotoPath(path))
    ) {
      res.status(400).json({ error: "One or more photo references are invalid." });
      return;
    }

    const reference = `SW-${new Date().getUTCFullYear()}-${randomUUID()
      .slice(0, 8)
      .toUpperCase()}`;
    const submissionId = randomUUID();
    const savedPhotoPaths = pendingPhotoPaths.map(
      (_path, index) => `submissions/${submissionId}/${index}.webp`,
    );
    let storage: ReturnType<typeof getWatchPhotoStorage> | undefined;
    let submissionSaved = false;
    try {
      if (pendingPhotoPaths.length) {
        storage = getWatchPhotoStorage();
        for (const [index, sourcePath] of pendingPhotoPaths.entries()) {
          const destinationPath = savedPhotoPaths[index];
          if (!SUBMISSION_SAVED_PHOTO_PATH_PATTERN.test(destinationPath)) {
            throw new Error("Generated an invalid saved customer photo path.");
          }
          const { error } = await storage
            .from(SUBMISSION_PHOTOS_BUCKET)
            .copy(sourcePath, destinationPath);
          if (error) throw error;
        }
      }

      const [row] = await db
        .insert(watchSubmissionsTable)
        .values({
          id: submissionId,
          reference,
          fullName: parsed.data.fullName.trim(),
          whatsapp: whatsapp,
watchLocation: parsed.data.watchLocation,
          brand: parsed.data.brand.trim(),
          model: parsed.data.model?.trim() || null,
          condition: parsed.data.condition,
          working: parsed.data.working,
          hasBoxAndPapers: parsed.data.hasBoxAndPapers,
          expectedPrice:
  parsed.data.expectedPrice == null
    ? null
    : String(parsed.data.expectedPrice),
expectedCurrency: parsed.data.expectedCurrency ?? "JOD",
          description: parsed.data.description?.trim() ?? "",
          imagePaths: savedPhotoPaths,
          consent: parsed.data.consent,
        })
        .returning({ reference: watchSubmissionsTable.reference, createdAt: watchSubmissionsTable.createdAt });
      submissionSaved = true;

      if (storage && pendingPhotoPaths.length) {
        const { error: pendingCleanupError } = await storage
          .from(SUBMISSION_PHOTOS_BUCKET)
          .remove(pendingPhotoPaths);
        if (pendingCleanupError) {
          logger.warn(
            { err: pendingCleanupError, count: pendingPhotoPaths.length },
            "Unable to remove staged photos after saving a customer submission",
          );
        }
      }

      res.status(201).json(CreateWatchSubmissionResponse.parse(row));
    } catch (error) {
      logger.error(
        { err: error, submissionId, uploadedCount: savedPhotoPaths.length },
        "Unable to save a customer submission with its photos",
      );
      if (storage && savedPhotoPaths.length && !submissionSaved) {
        try {
          const [existingSubmission] = await db
            .select({ id: watchSubmissionsTable.id })
            .from(watchSubmissionsTable)
            .where(eq(watchSubmissionsTable.id, submissionId))
            .limit(1);
          if (!existingSubmission) {
            const { error: cleanupError } = await storage
              .from(SUBMISSION_PHOTOS_BUCKET)
              .remove(savedPhotoPaths);
            if (cleanupError) throw cleanupError;
          }
        } catch (cleanupError) {
          logger.error(
            { err: cleanupError, submissionId },
            "Unable to verify or clean up photos after a failed customer submission",
          );
        }
      }
      res.status(503).json({ error: "Unable to save your submission right now. Please try again." });
    }
  },
);

router.get(
  "/admin/watch-submissions",
  requireAdmin,
  async (req, res): Promise<void> => {
    const parsed = GetAdminWatchSubmissionsQueryParams.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const rows = await db
      .select()
      .from(watchSubmissionsTable)
      .where(
        parsed.data.status
          ? eq(watchSubmissionsTable.status, parsed.data.status)
          : undefined,
      )
      .orderBy(desc(watchSubmissionsTable.createdAt));
    res.json(GetAdminWatchSubmissionsResponse.parse(rows.map(toApiSubmission)));
  },
);

router.get(
  "/admin/watch-submissions/:id",
  requireAdmin,
  async (req, res): Promise<void> => {
    const params = GetAdminWatchSubmissionParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const [row] = await db
      .select()
      .from(watchSubmissionsTable)
      .where(eq(watchSubmissionsTable.id, params.data.id))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: "Submission not found." });
      return;
    }
    res.json(GetAdminWatchSubmissionResponse.parse(toApiSubmission(row)));
  },
);

router.get(
  "/admin/watch-submissions/:id/photos/:index",
  requireAdmin,
  async (req, res): Promise<void> => {
    const params = GetAdminWatchSubmissionParams.safeParse(req.params);
    const rawPhotoIndex = req.params.index;
    const photoIndex =
      typeof rawPhotoIndex === "string" && /^\d+$/.test(rawPhotoIndex)
        ? Number(rawPhotoIndex)
        : -1;
    if (!params.success || !Number.isSafeInteger(photoIndex) || photoIndex < 0 || photoIndex >= customerPhotoMaxCount) {
      res.status(400).json({ error: "Invalid customer photo request." });
      return;
    }

    const [row] = await db
      .select({ imagePaths: watchSubmissionsTable.imagePaths })
      .from(watchSubmissionsTable)
      .where(eq(watchSubmissionsTable.id, params.data.id))
      .limit(1);
    const objectPath = row?.imagePaths[photoIndex];
    if (!objectPath || !SUBMISSION_SAVED_PHOTO_PATH_PATTERN.test(objectPath)) {
      res.status(404).json({ error: "Submission photo not found." });
      return;
    }

    try {
      const { data, error } = await getWatchPhotoStorage()
        .from(SUBMISSION_PHOTOS_BUCKET)
        .download(objectPath);
      if (error || !data) throw error ?? new Error("Storage returned no photo data.");
      res
        .set("Content-Type", "image/webp")
        .set("Cache-Control", "private, no-store")
        .set("X-Content-Type-Options", "nosniff")
        .send(Buffer.from(await data.arrayBuffer()));
    } catch (error) {
      logger.error(
        { err: error, submissionId: params.data.id, photoIndex },
        "Unable to serve a private customer submission photo",
      );
      res.status(503).json({ error: "Customer photo is temporarily unavailable." });
    }
  },
);

router.patch(
  "/admin/watch-submissions/:id",
  requireAdmin,
  async (req, res): Promise<void> => {
    const params = UpdateAdminWatchSubmissionParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = UpdateAdminWatchSubmissionBody.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
      res.status(400).json({ error: parsed.success ? "No changes supplied." : parsed.error.message });
      return;
    }
    const [row] = await db
      .update(watchSubmissionsTable)
      .set({
        ...parsed.data,
        purchaseOffer:
          parsed.data.purchaseOffer === undefined
            ? undefined
            : parsed.data.purchaseOffer === null
              ? null
              : String(parsed.data.purchaseOffer),
        updatedAt: new Date(),
      })
      .where(eq(watchSubmissionsTable.id, params.data.id))
      .returning();
    if (!row) {
      res.status(404).json({ error: "Submission not found." });
      return;
    }
    res.json(UpdateAdminWatchSubmissionResponse.parse(toApiSubmission(row)));
  },
);

router.delete(
  "/admin/watch-submissions/:id",
  requireAdmin,
  async (req, res): Promise<void> => {
    const params = GetAdminWatchSubmissionParams.safeParse(req.params);

    if (!params.success) {
      res.status(400).json({ error: "Invalid submission ID." });
      return;
    }

    try {
      const [row] = await db
        .select()
        .from(watchSubmissionsTable)
        .where(eq(watchSubmissionsTable.id, params.data.id))
        .limit(1);

      if (!row) {
        res.status(404).json({ error: "Submission not found." });
        return;
      }

      const photoPaths = row.imagePaths ?? [];

      const invalidPaths = photoPaths.some(
        (path) =>
          !SUBMISSION_SAVED_PHOTO_PATH_PATTERN.test(path) ||
          !path.startsWith(`submissions/${row.id}/`)
      );

      if (invalidPaths) {
        throw new Error("Invalid submission photo paths.");
      }

      if (photoPaths.length > 0) {
        const { error } = await getWatchPhotoStorage()
          .from(SUBMISSION_PHOTOS_BUCKET)
          .remove(photoPaths);

        if (error) throw error;
      }

      await db
        .delete(watchSubmissionsTable)
        .where(eq(watchSubmissionsTable.id, params.data.id));

      res.status(200).json({ success: true });

    } catch (error) {
      logger.error(
        { err: error, submissionId: params.data.id },
        "Unable to delete submission"
      );

      res.status(503).json({
        error: "Unable to delete submission. Please try again."
      });
    }
  },
);

export default router;
