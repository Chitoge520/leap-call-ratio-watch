import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { workspaceFeatures } from "@leap-watch/shared";
import mysql from "mysql2/promise";

@Injectable()
export class OpsService {
  constructor(private readonly config: ConfigService) {}

  async status() {
    const [database, legacy] = await Promise.all([this.databaseStatus(), this.legacyStatus()]);
    const features = {
      total: workspaceFeatures.length,
      native: workspaceFeatures.filter((item) => item.status === "native").length,
      bridge: workspaceFeatures.filter((item) => item.status === "legacy-bridge").length,
      planned: workspaceFeatures.filter((item) => item.status === "planned").length,
      items: workspaceFeatures
    };
    return envelope({
      service: {
        status: "ok",
        name: "leap-watch-api",
        timestamp: new Date().toISOString(),
        nodeEnv: process.env.NODE_ENV || "development"
      },
      features,
      database,
      legacy,
      config: {
        tushareConfigured: Boolean(this.config.get<string>("TUSHARE_TOKEN") || this.config.get<string>("TS_TOKEN") || process.env.TUSHARE_TOKEN || process.env.TS_TOKEN),
        openAiConfigured: Boolean(this.config.get<string>("OPENAI_API_KEY") || process.env.OPENAI_API_KEY),
        mysqlConfigured: Boolean(this.mysqlUrl()),
        legacyApiBase: this.legacyBase()
      }
    });
  }

  private async databaseStatus() {
    const uri = this.mysqlUrl();
    if (!uri) return { configured: false, connected: false, type: "mysql", error: "MYSQL_URL 未配置" };
    let pool: mysql.Pool | null = null;
    try {
      pool = mysql.createPool({ uri, waitForConnections: true, connectionLimit: 1 });
      await pool.query("SELECT 1 AS ok");
      return { configured: true, connected: true, type: "mysql" };
    } catch (error) {
      return { configured: true, connected: false, type: "mysql", error: (error as Error).message };
    } finally {
      await pool?.end().catch(() => undefined);
    }
  }

  private async legacyStatus() {
    const base = this.legacyBase();
    try {
      const response = await fetch(`${base}/api/job/status`, { signal: AbortSignal.timeout(2500) });
      return {
        configured: true,
        connected: response.ok,
        base,
        statusCode: response.status,
        jobState: response.ok ? await response.json().catch(() => null) : null
      };
    } catch (error) {
      return { configured: true, connected: false, base, error: (error as Error).message };
    }
  }

  private mysqlUrl() {
    return this.config.get<string>("MYSQL_URL") || this.config.get<string>("LEGACY_MYSQL_URL") || process.env.MYSQL_URL || "";
  }

  private legacyBase() {
    return (this.config.get<string>("LEGACY_API_BASE") || "http://localhost:4173").replace(/\/$/, "");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}
