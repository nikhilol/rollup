import Database from "better-sqlite3"
import { drizzle } from "drizzle-orm/better-sqlite3"
import * as schema from "./schema"
import path from "path"
import { mkdirSync } from "fs"
import os from "os"

const DB_PATH = path.join(
  os.homedir(),
  ".rollup",
  "app.db"
)

declare global {
  // eslint-disable-next-line no-var
  var __db: ReturnType<typeof drizzle<typeof schema>> | undefined
}

function createDb() {
  mkdirSync(path.dirname(DB_PATH), { recursive: true })
  const sqlite = new Database(DB_PATH)
  sqlite.pragma("journal_mode = WAL")
  sqlite.pragma("foreign_keys = ON")

  // Migration: if schema lacks `kind`, drop and recreate (v1 → v2)
  const cols = sqlite.pragma("table_info(nodes)") as Array<{ name: string }>
  const colNames = cols.map((c) => c.name)
  if (colNames.length > 0 && !colNames.includes("kind")) {
    console.log("[db] migrating schema to v2 (area/habit/metric/task model)…")
    sqlite.exec("DROP TABLE IF EXISTS entries")
    sqlite.exec("DROP TABLE IF EXISTS nodes")
  }
  // Migration: add start_value column if missing (v2 → v3)
  if (colNames.includes("kind") && !colNames.includes("start_value")) {
    console.log("[db] migrating schema to v3 (adding start_value)…")
    sqlite.exec("ALTER TABLE nodes ADD COLUMN start_value REAL")
  }
  // Migration: add frequency columns if missing (v3 → v4)
  const colNames4 = (sqlite.pragma("table_info(nodes)") as Array<{ name: string }>).map(c => c.name)
  if (colNames4.includes("kind") && !colNames4.includes("target_frequency")) {
    console.log("[db] migrating schema to v4 (adding habit frequency)…")
    sqlite.exec("ALTER TABLE nodes ADD COLUMN target_frequency REAL")
    sqlite.exec("ALTER TABLE nodes ADD COLUMN frequency_period TEXT")
  }

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS nodes (
      id                  TEXT PRIMARY KEY,
      name                TEXT NOT NULL,
      description         TEXT,
      health_score        REAL NOT NULL DEFAULT 50,
      weight              REAL NOT NULL DEFAULT 1,
      trajectory          TEXT NOT NULL DEFAULT 'unknown',
      resource_consumption TEXT,
      parent_id           TEXT,
      child_ids           TEXT NOT NULL DEFAULT '[]',
      dependency_ids      TEXT NOT NULL DEFAULT '[]',
      dependent_ids       TEXT NOT NULL DEFAULT '[]',
      tags                TEXT,
      current_state       TEXT,
      target_state        TEXT,
      pos_x               REAL NOT NULL DEFAULT 0,
      pos_y               REAL NOT NULL DEFAULT 0,
      kind                TEXT NOT NULL DEFAULT 'habit',
      unit                TEXT,
      custom_unit         TEXT,
      target_frequency    REAL,
      frequency_period    TEXT,
      start_value         REAL,
      target_value        REAL,
      status              TEXT,
      completion          REAL,
      deadline            TEXT,
      created_at          TEXT NOT NULL,
      updated_at          TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS entries (
      id        TEXT PRIMARY KEY,
      node_id   TEXT NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
      value     TEXT NOT NULL,
      note      TEXT,
      timestamp INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chats (
      id          TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      parent_id   TEXT,
      parent_name TEXT,
      messages    TEXT NOT NULL DEFAULT '[]',
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
  `)

  return drizzle(sqlite, { schema })
}

export const db: ReturnType<typeof drizzle<typeof schema>> =
  globalThis.__db ?? (globalThis.__db = createDb())
