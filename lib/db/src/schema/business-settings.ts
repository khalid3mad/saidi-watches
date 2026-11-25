import { createInsertSchema } from "drizzle-zod";
import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const businessSettingsTable = pgTable("saidi_business_settings", {
  id: integer("id").primaryKey().default(1),
  businessName: text("business_name").notNull(),
  arabicName: text("arabic_name").notNull(),
  instagramUrl: text("instagram_url").notNull(),
  whatsappNumber: text("whatsapp_number"),
  logoUrl: text("logo_url"),
  locationAr: text("location_ar").notNull(),
  locationEn: text("location_en").notNull(),
  headlineAr: text("headline_ar").notNull(),
  subtitleAr: text("subtitle_ar").notNull(),
  supportTextAr: text("support_text_ar").notNull(),
  headlineEn: text("headline_en").notNull(),
  subtitleEn: text("subtitle_en").notNull(),
  supportTextEn: text("support_text_en").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertBusinessSettingsSchema = createInsertSchema(businessSettingsTable).omit({
  id: true,
  updatedAt: true,
});

export type InsertBusinessSettings = typeof businessSettingsTable.$inferInsert;
export type BusinessSettings = typeof businessSettingsTable.$inferSelect;
