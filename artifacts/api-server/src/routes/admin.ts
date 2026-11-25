import { Router, type IRouter } from "express";
import { and, count, eq, isNull } from "drizzle-orm";
import { GetAdminDashboardResponse } from "@workspace/api-zod";
import { db, watchesTable, watchSubmissionsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

router.get("/admin/dashboard", requireAdmin, async (_req, res): Promise<void> => {
  const activeWatchFilter = isNull(watchesTable.archivedAt);
  const [
    [available],
    [reserved],
    [sold],
    [newSubmissions],
    [reviewingSubmissions],
  ] = await Promise.all([
    db
      .select({ total: count() })
      .from(watchesTable)
      .where(and(activeWatchFilter, eq(watchesTable.availability, "Available"))),
    db
      .select({ total: count() })
      .from(watchesTable)
      .where(and(activeWatchFilter, eq(watchesTable.availability, "Reserved"))),
    db
      .select({ total: count() })
      .from(watchesTable)
      .where(and(activeWatchFilter, eq(watchesTable.availability, "Sold"))),
    db
      .select({ total: count() })
      .from(watchSubmissionsTable)
      .where(eq(watchSubmissionsTable.status, "New")),
    db
      .select({ total: count() })
      .from(watchSubmissionsTable)
      .where(eq(watchSubmissionsTable.status, "Reviewing")),
  ]);

  res.json(
    GetAdminDashboardResponse.parse({
      availableWatches: available?.total ?? 0,
      reservedWatches: reserved?.total ?? 0,
      soldWatches: sold?.total ?? 0,
      newSubmissions: newSubmissions?.total ?? 0,
      reviewingSubmissions: reviewingSubmissions?.total ?? 0,
    }),
  );
});

export default router;
