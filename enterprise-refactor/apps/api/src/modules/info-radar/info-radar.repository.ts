import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import mysql, { type Pool } from "mysql2/promise";

@Injectable()
export class InfoRadarRepository {
  private pool?: Pool;

  constructor(private readonly config: ConfigService) {}

  async metrics() {
    const totals = await this.get(`SELECT COUNT(*) AS total,
      SUM(DATE(COALESCE(published_at, collected_at)) = CURRENT_DATE()) AS today,
      SUM(total_score >= 75) AS highSignal,
      SUM(translation_status='success') AS translated,
      SUM(language <> 'zh' AND (title_zh IS NULL OR title_zh='')) AS pendingTranslation,
      ROUND(AVG(total_score), 1) AS averageScore FROM info_items`);
    const sources = await this.get(`SELECT COUNT(*) AS totalSources,
      SUM(enabled=1 AND last_error IS NULL) AS healthySources,
      SUM(tier IN ('S','A')) AS primarySources FROM info_sources`);
    const run = await this.get(`SELECT id, started_at AS startedAt, finished_at AS finishedAt, status,
      fetched_count AS fetched, inserted_count AS inserted, error_count AS errors
      FROM info_collection_runs ORDER BY id DESC LIMIT 1`);
    return { ...totals, ...sources, latestRun: run || null };
  }

  async sources() {
    return this.all(`SELECT source_key AS sourceKey, name, tier, category, region, language,
      feed_url AS feedUrl, homepage_url AS homepageUrl, enabled, last_success_at AS lastSuccessAt,
      last_error AS lastError FROM info_sources ORDER BY tier ASC, name ASC`);
  }

  async items(query: Record<string, string>) {
    const page = Math.max(1, Number(query.page || 1));
    const pageSize = Math.max(10, Math.min(100, Number(query.pageSize || 25)));
    const where: string[] = [];
    const values: unknown[] = [];
    const search = String(query.search || "").trim();
    const tier = String(query.tier || "").trim().toUpperCase();
    const category = String(query.category || "").trim();
    const region = String(query.region || "").trim();
    const date = String(query.date || "").trim();
    if (search) {
      where.push("(i.title LIKE ? OR i.title_zh LIKE ? OR i.summary LIKE ? OR i.summary_zh LIKE ? OR i.themes_json LIKE ? OR s.name LIKE ?)");
      values.push(...Array(6).fill(`%${search}%`));
    }
    if (/^[A-D]$/.test(tier)) {
      where.push("s.tier = ?");
      values.push(tier);
    }
    if (category) {
      where.push("s.category = ?");
      values.push(category);
    }
    if (region) {
      where.push("s.region = ?");
      values.push(region);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      where.push("DATE(COALESCE(i.published_at, i.collected_at)) = ?");
      values.push(date);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const count = await this.get(`SELECT COUNT(*) AS total FROM info_items i JOIN info_sources s ON s.id=i.source_id ${clause}`, values);
    const rows = await this.all(`SELECT i.id, i.title, i.title_zh AS titleZh, i.url, i.summary, i.summary_zh AS summaryZh,
      i.translation_status AS translationStatus, i.translation_model AS translationModel,
      i.published_at AS publishedAt, i.collected_at AS collectedAt,
      i.themes_json AS themesJson, i.reliability_score AS reliabilityScore, i.relevance_score AS relevanceScore,
      i.impact_score AS impactScore, i.total_score AS totalScore, i.verification_status AS verificationStatus,
      s.source_key AS sourceKey, s.name AS sourceName, s.tier, s.category, s.region
      FROM info_items i JOIN info_sources s ON s.id=i.source_id ${clause}
      ORDER BY COALESCE(i.published_at, i.collected_at) DESC, i.total_score DESC LIMIT ? OFFSET ?`,
    [...values, pageSize, (page - 1) * pageSize]);
    return { page, pageSize, total: Number(count?.total || 0), items: rows.map(normalizeRow) };
  }

  async item(id: number) {
    const row = await this.get(`SELECT i.id, i.title, i.title_zh AS titleZh, i.url, i.summary, i.summary_zh AS summaryZh,
      i.translation_status AS translationStatus, i.translation_model AS translationModel, i.translation_error AS translationError,
      i.published_at AS publishedAt, i.collected_at AS collectedAt, i.themes_json AS themesJson,
      i.reliability_score AS reliabilityScore, i.relevance_score AS relevanceScore, i.impact_score AS impactScore,
      i.total_score AS totalScore, i.verification_status AS verificationStatus, i.raw_json AS rawJson,
      s.source_key AS sourceKey, s.name AS sourceName, s.tier, s.category, s.region, s.homepage_url AS homepageUrl
      FROM info_items i JOIN info_sources s ON s.id=i.source_id WHERE i.id=?`, [id]);
    if (!row) throw new Error(`信息雷达条目不存在：${id}`);
    return normalizeRow(row);
  }

  private async getPool() {
    if (this.pool) return this.pool;
    const uri = this.config.get<string>("MYSQL_URL") || this.config.get<string>("LEGACY_MYSQL_URL");
    if (!uri) throw new Error("MYSQL_URL is required for native info radar.");
    this.pool = mysql.createPool({ uri, waitForConnections: true, connectionLimit: 8 });
    return this.pool;
  }

  private async all(sql: string, params: unknown[] = []) {
    const [rows] = await (await this.getPool()).query(sql, params);
    return rows as Record<string, unknown>[];
  }

  private async get(sql: string, params: unknown[] = []) {
    const rows = await this.all(sql, params);
    return rows[0] || null;
  }
}

function normalizeRow(row: Record<string, unknown>) {
  let themes: unknown[] = [];
  try {
    themes = JSON.parse(String(row.themesJson || "[]"));
  } catch {
    themes = [];
  }
  return { ...row, themes, themesJson: undefined };
}
