import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import { pgTable, text, numeric, boolean, timestamp, uuid } from "drizzle-orm/pg-core";

export const watchesTable = pgTable("saidi_watches", {
  id: uuid("id").primaryKey().defaultRandom(),
  brand: text("brand").notNull(),
  model: text("model"),
  referenceNumber: text("reference_number"),
  price: numeric("price", { precision: 12, scale: 3 }).notNull(),
  originalPrice: numeric("original_price", { precision: 12, scale: 3 }),
  description: text("description").notNull(),
  condition: text("condition").notNull().default("Good"),
  availability: text("availability").notNull().default("Available"),
  imagePaths: text("image_paths").array().notNull().default(sql`'{}'::text[]`),
  featured: boolean("featured").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
});

export const insertWatchSchema = createInsertSchema(watchesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  archivedAt: true,
});

export type InsertWatch = typeof watchesTable.$inferInsert;
export type Watch = typeof watchesTable.$inferSelect;
