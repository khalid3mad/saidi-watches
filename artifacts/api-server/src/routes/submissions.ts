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
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

const submissionLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many submissions. Please try again later." },
});

function toApiSubmission(row: typeof watchSubmissionsTable.$inferSelect) {
  return {
    id: row.id,
    reference: row.reference,
    fullName: row.fullName,
    whatsapp: row.whatsapp,
    brand: row.brand,
    model: row.model,
    condition: row.condition,
    working: row.working,
    hasBoxAndPapers: row.hasBoxAndPapers,
    expectedPrice: row.expectedPrice === null ? null : Number(row.expectedPrice),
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
    if ((parsed.data.website ?? "").trim()) {
      res.status(400).json({ error: "Invalid submission." });
      return;
    }
    if (parsed.data.imagePaths?.length) {
      res.status(503).json({ error: "Photo upload is currently unavailable." });
      return;
    }

    const reference = `SW-${new Date().getUTCFullYear()}-${randomUUID()
      .slice(0, 8)
      .toUpperCase()}`;
    const [row] = await db
      .insert(watchSubmissionsTable)
      .values({
        reference,
        fullName: parsed.data.fullName.trim(),
        whatsapp: westernDigits(parsed.data.whatsapp),
        brand: parsed.data.brand.trim(),
        model: parsed.data.model?.trim() || null,
        condition: parsed.data.condition,
        working: parsed.data.working,
        hasBoxAndPapers: parsed.data.hasBoxAndPapers,
        expectedPrice:
          parsed.data.expectedPrice == null
            ? null
            : String(parsed.data.expectedPrice),
        description: parsed.data.description.trim(),
        imagePaths: [],
        consent: parsed.data.consent,
      })
      .returning({ reference: watchSubmissionsTable.reference, createdAt: watchSubmissionsTable.createdAt });

    res
      .status(201)
      .json(CreateWatchSubmissionResponse.parse(row));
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

export default router;
