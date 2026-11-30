import { Router, type IRouter } from "express";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNull,
  lte,
  or,
} from "drizzle-orm";
import {
  DeleteWatchParams,
  DeleteWatchResponse,
  CreateWatchBody,
  CreateWatchResponse,
  GetWatchHighlightsResponse,
  GetWatchParams,
  GetWatchResponse,
  GetWatchesQueryParams,
  GetWatchesResponse,
  UpdateWatchBody,
  UpdateWatchParams,
  UpdateWatchResponse,
} from "@workspace/api-zod";
import { db, watchesTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middlewares/requireAdmin";
import {
  getWatchPhotoObjectPath,
  normalizeWatchPhotoReferences,
} from "../lib/watchPhotoStorage";
import { cleanupUnusedWatchPhotos } from "../lib/watchPhotoCleanup";

const router: IRouter = Router();

function toApiWatch(row: typeof watchesTable.$inferSelect) {
  return {
    id: row.id,
    brand: row.brand,
    model: row.model,
    referenceNumber: row.referenceNumber,
    price: Number(row.price),
    originalPrice: row.originalPrice === null ? null : Number(row.originalPrice),
    description: row.description,
    condition: row.condition,
    availability: row.availability,
    imagePaths: row.imagePaths,
    featured: row.featured,
    createdAt: row.createdAt,
  };
}

function numberFields<T extends { price?: number; originalPrice?: number | null }>(
  body: T,
): Omit<T, "price" | "originalPrice"> & { price?: string; originalPrice?: string | null } {
  return {
    ...body,
    ...(body.price === undefined ? {} : { price: String(body.price) }),
    ...(body.originalPrice === undefined
      ? {}
      : {
          originalPrice:
            body.originalPrice === null ? null : String(body.originalPrice),
        }),
  } as Omit<T, "price" | "originalPrice"> & {
    price?: string;
    originalPrice?: string | null;
  };
}

router.get("/watches", async (req, res): Promise<void> => {
  const parsed = GetWatchesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const query = parsed.data;
  const filters = [isNull(watchesTable.archivedAt)];
  if (query.search?.trim()) {
    const term = `%${query.search.trim()}%`;
    const searchClause = or(
      ilike(watchesTable.brand, term),
      ilike(watchesTable.model, term),
      ilike(watchesTable.referenceNumber, term),
    );
    if (searchClause) filters.push(searchClause);
  }
  if (query.brand?.trim()) filters.push(ilike(watchesTable.brand, `%${query.brand.trim()}%`));
  if (query.condition) filters.push(eq(watchesTable.condition, query.condition));
  if (query.availability) filters.push(eq(watchesTable.availability, query.availability));
  if (query.minPrice !== undefined) filters.push(gte(watchesTable.price, String(query.minPrice)));
  if (query.maxPrice !== undefined) filters.push(lte(watchesTable.price, String(query.maxPrice)));

  const sortOrder =
    query.sort === "price_asc"
      ? asc(watchesTable.price)
      : query.sort === "price_desc"
        ? desc(watchesTable.price)
        : desc(watchesTable.createdAt);
  const where = and(...filters);
  const [rows, totals] = await Promise.all([
    db.select().from(watchesTable).where(where).orderBy(sortOrder),
    db.select({ total: count() }).from(watchesTable).where(where),
  ]);

  res.json(
    GetWatchesResponse.parse({
      items: rows.map(toApiWatch),
      total: totals[0]?.total ?? 0,
    }),
  );
});

router.get("/watches/highlights", async (_req, res): Promise<void> => {
  const where = isNull(watchesTable.archivedAt);
  const [featured, latest] = await Promise.all([
    db
      .select()
      .from(watchesTable)
      .where(and(where, eq(watchesTable.featured, true)))
      .orderBy(desc(watchesTable.createdAt))
      .limit(4),
    db
      .select()
      .from(watchesTable)
      .where(where)
      .orderBy(desc(watchesTable.createdAt))
      .limit(4),
  ]);
  res.json(
    GetWatchHighlightsResponse.parse({
      featured: featured.map(toApiWatch),
      latest: latest.map(toApiWatch),
    }),
  );
});

router.post("/watches", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateWatchBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  let imagePaths: string[] | undefined;
  try {
    imagePaths = normalizeWatchPhotoReferences(parsed.data.imagePaths);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Invalid watch photos." });
    return;
  }

  const [row] = await db
    .insert(watchesTable)
    .values({
      brand: parsed.data.brand,
      model: parsed.data.model ?? null,
      referenceNumber: parsed.data.referenceNumber ?? null,
      price: String(parsed.data.price),
      originalPrice:
        parsed.data.originalPrice == null
          ? null
          : String(parsed.data.originalPrice),
      description: parsed.data.description?.trim() ?? "",
      condition: parsed.data.condition ?? "Good",
      availability: parsed.data.availability ?? "Available",
      imagePaths: imagePaths ?? [],
      featured: parsed.data.featured ?? false,
    })
    .returning();
  res.status(201).json(CreateWatchResponse.parse(toApiWatch(row)));
});

router.get("/watches/:id", async (req, res): Promise<void> => {
  const params = GetWatchParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [row] = await db
    .select()
    .from(watchesTable)
    .where(and(eq(watchesTable.id, params.data.id), isNull(watchesTable.archivedAt)))
    .limit(1);
  if (!row) {
    res.status(404).json({ error: "Watch not found." });
    return;
  }
  res.json(GetWatchResponse.parse(toApiWatch(row)));
});

router.patch("/watches/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = UpdateWatchParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateWatchBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [existing] = await db
    .select({ imagePaths: watchesTable.imagePaths })
    .from(watchesTable)
    .where(and(eq(watchesTable.id, params.data.id), isNull(watchesTable.archivedAt)))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Watch not found." });
    return;
  }

  let imagePaths: string[] | undefined;
  try {
    imagePaths = normalizeWatchPhotoReferences(parsed.data.imagePaths, existing.imagePaths);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Invalid watch photos." });
    return;
  }

  const changes = numberFields(parsed.data);
  const [row] = await db
    .update(watchesTable)
    .set({
      ...changes,
      imagePaths,
      updatedAt: new Date(),
    })
    .where(and(eq(watchesTable.id, params.data.id), isNull(watchesTable.archivedAt)))
    .returning();
  if (!row) {
    res.status(404).json({ error: "Watch not found." });
    return;
  }
  res.json(UpdateWatchResponse.parse(toApiWatch(row)));
});

router.delete("/watches/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = DeleteWatchParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [row] = await db
    .delete(watchesTable)
    .where(eq(watchesTable.id, params.data.id))
    .returning({ id: watchesTable.id, imagePaths: watchesTable.imagePaths });
  if (!row) {
    res.status(404).json({ error: "Watch not found." });
    return;
  }
  let cleanup;
  try {
    cleanup = await cleanupUnusedWatchPhotos(row.imagePaths);
  } catch (error) {
    logger.error({ err: error, watchId: row.id }, "Watch was deleted but photo cleanup could not be completed");
    res.json(
      DeleteWatchResponse.parse({
        id: row.id,
        deletedPhotoPaths: [],
        failedPhotoPaths: row.imagePaths.filter((imagePath) =>
          getWatchPhotoObjectPath(imagePath),
        ),
        retainedPhotoPaths: [],
      }),
    );
    return;
  }
  res.json(
    DeleteWatchResponse.parse({
      id: row.id,
      deletedPhotoPaths: cleanup.deleted,
      failedPhotoPaths: cleanup.failed,
      retainedPhotoPaths: cleanup.retained,
    }),
  );
});

export default router;
