import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { pgTable, text, numeric, boolean, timestamp, uuid } from "drizzle-orm/pg-core";

export const watchSubmissionsTable = pgTable("saidi_watch_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  reference: text("reference").notNull().unique(),
  fullName: text("full_name").notNull(),
  whatsapp: text("whatsapp").notNull(),
watchLocation: text("watch_location").notNull(),
  brand: text("brand").notNull(),
  model: text("model"),
  condition: text("condition").notNull(),
  working: boolean("working").notNull(),
  hasBoxAndPapers: boolean("has_box_and_papers").notNull(),
  expectedPrice: numeric("expected_price", { precision: 12, scale: 3 }),
expectedCurrency: text("expected_currency").notNull().default("JOD"),
  description: text("description").notNull().default(""),
  imagePaths: text("image_paths").array().notNull().default(sql`'{}'::text[]`),
  consent: boolean("consent").notNull(),
  status: text("status").notNull().default("New"),
  internalNotes: text("internal_notes"),
  purchaseOffer: numeric("purchase_offer", { precision: 12, scale: 3 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertWatchSubmissionSchema = createInsertSchema(watchSubmissionsTable).omit({
  id: true,
  reference: true,
  status: true,
  internalNotes: true,
  purchaseOffer: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertWatchSubmission = typeof watchSubmissionsTable.$inferInsert;
export type WatchSubmission = typeof watchSubmissionsTable.$inferSelect;
