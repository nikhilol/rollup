import { sqliteTable, text, real, integer } from "drizzle-orm/sqlite-core"

export const nodes = sqliteTable("nodes", {
  id:                  text("id").primaryKey(),
  name:                text("name").notNull(),
  description:         text("description"),
  healthScore:         real("health_score").notNull().default(50),
  weight:              real("weight").notNull().default(1),
  trajectory:          text("trajectory").notNull().default("unknown"),
  resourceConsumption: text("resource_consumption", { mode: "json" })
                         .$type<{ timeHoursPerWeek?: number; energyLevel?: string; money?: number } | null>(),
  parentId:            text("parent_id"),
  childIds:            text("child_ids", { mode: "json" }).$type<string[]>().notNull(),
  dependencyIds:       text("dependency_ids", { mode: "json" }).$type<string[]>().notNull(),
  dependentIds:        text("dependent_ids", { mode: "json" }).$type<string[]>().notNull(),
  tags:                text("tags", { mode: "json" }).$type<string[] | null>(),
  currentState:        text("current_state", { mode: "json" })
                         .$type<string | number | Record<string, unknown> | null>(),
  targetState:         text("target_state", { mode: "json" })
                         .$type<string | number | Record<string, unknown> | null>(),
  posX:                real("pos_x").notNull().default(0),
  posY:                real("pos_y").notNull().default(0),
  kind:                text("kind").notNull().default("habit"),
  unit:                text("unit"),
  customUnit:          text("custom_unit"),
  targetFrequency:     real("target_frequency"),
  frequencyPeriod:     text("frequency_period"),
  startValue:          real("start_value"),
  targetValue:         real("target_value"),
  status:              text("status"),
  completion:          real("completion"),
  deadline:            text("deadline"),
  createdAt:           text("created_at").notNull(),
  updatedAt:           text("updated_at").notNull(),
})

export const entries = sqliteTable("entries", {
  id:        text("id").primaryKey(),
  nodeId:    text("node_id").notNull(),
  value:     text("value", { mode: "json" }).$type<string | number | boolean>().notNull(),
  note:      text("note"),
  timestamp: integer("timestamp").notNull(),
})

export const chats = sqliteTable("chats", {
  id:         text("id").primaryKey(),
  title:      text("title").notNull(),
  parentId:   text("parent_id"),
  parentName: text("parent_name"),
  messages:   text("messages", { mode: "json" }).$type<unknown[]>().notNull(),
  createdAt:  text("created_at").notNull(),
  updatedAt:  text("updated_at").notNull(),
})

export type DbNode = typeof nodes.$inferSelect
export type DbEntry = typeof entries.$inferSelect
export type InsertNode = typeof nodes.$inferInsert
export type InsertEntry = typeof entries.$inferInsert
export type DbChat = typeof chats.$inferSelect
export type InsertChat = typeof chats.$inferInsert
