import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import {
  GetBusinessSettingsResponse,
  UpdateBusinessSettingsBody,
  UpdateBusinessSettingsResponse,
} from "@workspace/api-zod";
import { db, businessSettingsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

const defaultSettings = {
  id: 1,
  businessName: "Saidi Watches",
  arabicName: "الصعيدي للساعات",
  instagramUrl: "https://www.instagram.com/saidi.watches/",
  whatsappNumber: "962797037754",
  logoUrl: null,
  locationAr: "عمّان - وسط البلد - مجمع الشابسوغ",
  locationEn: "Al-Shabsough Commercial Complex, Downtown Amman, Jordan",
  headlineAr: "الصعيدي للساعات",
  subtitleAr: "بيع وشراء الساعات في قلب عمّان",
  supportTextAr:
    "تصفح مجموعتنا من الساعات الجديدة والمستعملة، أو اعرض ساعتك للبيع واحصل على عرض سعر منا.",
  headlineEn: "Saidi Watches",
  subtitleEn: "Buy and sell watches in the heart of Amman",
  supportTextEn:
    "Explore our new and pre-owned watches, or send us your watch for an evaluation.",
};

async function ensureSettings() {
  await db
    .insert(businessSettingsTable)
    .values(defaultSettings)
    .onConflictDoNothing({ target: businessSettingsTable.id });
  const [row] = await db
    .select()
    .from(businessSettingsTable)
    .where(eq(businessSettingsTable.id, 1))
    .limit(1);
  return row;
}

function toApiSettings(row: typeof businessSettingsTable.$inferSelect) {
  return {
    businessName: row.businessName,
    arabicName: row.arabicName,
    instagramUrl: row.instagramUrl,
    whatsappNumber: row.whatsappNumber,
    logoUrl: row.logoUrl,
    locationAr: row.locationAr,
    locationEn: row.locationEn,
    headlineAr: row.headlineAr,
    subtitleAr: row.subtitleAr,
    supportTextAr: row.supportTextAr,
    headlineEn: row.headlineEn,
    subtitleEn: row.subtitleEn,
    supportTextEn: row.supportTextEn,
  };
}

router.get("/settings", async (_req, res): Promise<void> => {
  const row = await ensureSettings();
  res.json(GetBusinessSettingsResponse.parse(toApiSettings(row)));
});

router.patch("/admin/settings", requireAdmin, async (req, res): Promise<void> => {
  const parsed = UpdateBusinessSettingsBody.safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    res.status(400).json({ error: parsed.success ? "No changes supplied." : parsed.error.message });
    return;
  }
  if (parsed.data.logoUrl) {
    try {
      const logoUrl = new URL(parsed.data.logoUrl);
      if (logoUrl.protocol !== "https:") throw new Error("https required");
    } catch {
      res.status(400).json({ error: "Logo URL must be a valid HTTPS address." });
      return;
    }
  }

  await ensureSettings();
  const [row] = await db
    .update(businessSettingsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(businessSettingsTable.id, 1))
    .returning();
  res.json(UpdateBusinessSettingsResponse.parse(toApiSettings(row)));
});

export default router;
