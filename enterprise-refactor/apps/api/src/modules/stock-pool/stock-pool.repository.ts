import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import mysql, { type Pool } from "mysql2/promise";

export interface StockPoolRow {
  tsCode: string;
  name: string;
  theme: string;
  sector: string;
  tags: string;
  note: string;
  source: string;
  createdAt: string;
  updatedAt: string;
  lastAnalyzedAt: string;
}

export interface StockPoolUpsert {
  tsCode: string;
  name?: string;
  theme?: string;
  sector?: string;
  tags?: string;
  note?: string;
  source?: string;
  rawJson?: string;
  lastAnalyzedAt?: string;
}

@Injectable()
export class StockPoolRepository {
  private pool?: Pool;
  private ready?: Promise<void>;

  constructor(private readonly config: ConfigService) {}

  async list(query = "", limit = 500) {
    await this.ensureTable();
    const cappedLimit = Math.min(5000, Math.max(1, Number(limit || 500)));
    const keyword = `%${query.trim()}%`;
    const where = query.trim()
      ? "WHERE ts_code LIKE ? OR name LIKE ? OR theme LIKE ? OR sector LIKE ? OR tags LIKE ? OR note LIKE ?"
      : "";
    const params = query.trim() ? [keyword, keyword, keyword, keyword, keyword, keyword, cappedLimit] : [cappedLimit];
    const rows = await this.all(
      `SELECT ts_code, name, theme, sector, tags, note, source, created_at, updated_at, last_analyzed_at
       FROM screenshot_stock_pool ${where}
       ORDER BY updated_at DESC
       LIMIT ?`,
      params
    );
    return rows.map(normalizeRow);
  }

  async upsert(input: StockPoolUpsert) {
    await this.ensureTable();
    const tsCode = normalizeTsCode(input.tsCode);
    const existing = await this.get("SELECT * FROM screenshot_stock_pool WHERE ts_code = ?", [tsCode]);
    const now = mysqlDateTime(new Date());
    const row = {
      tsCode,
      name: clean(input.name ?? existing?.name),
      theme: clean(input.theme ?? existing?.theme),
      sector: clean(input.sector ?? existing?.sector),
      tags: clean(input.tags ?? existing?.tags),
      note: clean(input.note ?? existing?.note),
      source: clean(input.source ?? existing?.source ?? "manual"),
      rawJson: clean(input.rawJson ?? existing?.raw_json ?? "{}"),
      createdAt: String(existing?.created_at || now),
      updatedAt: now,
      lastAnalyzedAt: normalizeNullableDate(input.lastAnalyzedAt ?? existing?.last_analyzed_at)
    };
    await this.execute(
      `INSERT INTO screenshot_stock_pool
         (ts_code, name, theme, sector, tags, note, source, raw_json, created_at, updated_at, last_analyzed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         theme = VALUES(theme),
         sector = VALUES(sector),
         tags = VALUES(tags),
         note = VALUES(note),
         source = VALUES(source),
         raw_json = VALUES(raw_json),
         updated_at = VALUES(updated_at),
         last_analyzed_at = VALUES(last_analyzed_at)`,
      [row.tsCode, row.name, row.theme, row.sector, row.tags, row.note, row.source, row.rawJson, row.createdAt, row.updatedAt, row.lastAnalyzedAt]
    );
    return row;
  }

  async remove(tsCode: string) {
    await this.ensureTable();
    const normalized = normalizeTsCode(tsCode);
    await this.execute("DELETE FROM screenshot_stock_pool WHERE ts_code = ?", [normalized]);
    return normalized;
  }

  private async ensureTable() {
    if (!this.ready) {
      this.ready = this.execute(`
        CREATE TABLE IF NOT EXISTS screenshot_stock_pool (
          ts_code VARCHAR(16) PRIMARY KEY,
          name VARCHAR(128) DEFAULT '',
          theme VARCHAR(128) DEFAULT '',
          sector VARCHAR(128) DEFAULT '',
          tags VARCHAR(512) DEFAULT '',
          note TEXT NULL,
          source VARCHAR(64) DEFAULT '',
          raw_json LONGTEXT NULL,
          created_at DATETIME(3) NOT NULL,
          updated_at DATETIME(3) NOT NULL,
          last_analyzed_at DATETIME(3) NULL,
          INDEX idx_screenshot_stock_pool_updated (updated_at),
          INDEX idx_screenshot_stock_pool_name (name),
          INDEX idx_screenshot_stock_pool_theme (theme)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `).then(() => undefined);
    }
    return this.ready;
  }

  private async getPool() {
    if (this.pool) return this.pool;
    const uri = this.config.get<string>("MYSQL_URL") || this.config.get<string>("LEGACY_MYSQL_URL");
    if (!uri) throw new Error("MYSQL_URL is required for native stock pool.");
    this.pool = mysql.createPool({ uri, waitForConnections: true, connectionLimit: 8 });
    return this.pool;
  }

  private async all(sql: string, params: any[] = []) {
    const [rows] = await (await this.getPool()).query(sql, params);
    return rows as Record<string, unknown>[];
  }

  private async get(sql: string, params: any[] = []) {
    const rows = await this.all(sql, params);
    return rows[0] || null;
  }

  private async execute(sql: string, params: any[] = []) {
    await (await this.getPool()).execute(sql, params);
  }
}

function normalizeRow(row: Record<string, unknown>): StockPoolRow {
  return {
    tsCode: String(row.ts_code || ""),
    name: clean(row.name),
    theme: clean(row.theme),
    sector: clean(row.sector),
    tags: clean(row.tags),
    note: clean(row.note),
    source: clean(row.source),
    createdAt: dateString(row.created_at),
    updatedAt: dateString(row.updated_at),
    lastAnalyzedAt: dateString(row.last_analyzed_at)
  };
}

function normalizeTsCode(value: unknown) {
  const tsCode = String(value || "").trim().toUpperCase();
  if (!/^\d{6}\.(SH|SZ|BJ)$/.test(tsCode)) {
    throw new Error("tsCode must look like 603124.SH.");
  }
  return tsCode;
}

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function mysqlDateTime(date: Date) {
  return date.toISOString().slice(0, 23).replace("T", " ");
}

function normalizeNullableDate(value: unknown) {
  const text = clean(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? text : mysqlDateTime(date);
}

function dateString(value: unknown) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString();
  return String(value);
}
