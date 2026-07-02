import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { workspaceFeatures } from "@leap-watch/shared";
import mysql from "mysql2/promise";

@Injectable()
export class OpsService {
  constructor(private readonly config: ConfigService) {}

  async status() {
    const [database, legacy, ai] = await Promise.all([this.databaseStatus(), this.legacyStatus(), this.aiStatus()]);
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
      ai,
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

  private async aiStatus() {
    const configured = Boolean(this.config.get<string>("OPENAI_API_KEY") || process.env.OPENAI_API_KEY);
    const deepSeekBalance = await this.deepSeekBalance(configured);
    return {
      openAiConfigured: configured,
      deepSeekBalance
    };
  }

  private async deepSeekBalance(configured: boolean) {
    const enabled = this.config.get<string>("DEEPSEEK_BALANCE_ENABLED") !== "0";
    const base = this.deepSeekApiRoot();
    if (!enabled) {
      return { enabled, provider: "deepseek", configured, available: false, balanceInfos: [], error: "DeepSeek balance monitor is disabled." };
    }
    if (!configured || !base.includes("api.deepseek.com")) {
      return { enabled, provider: "deepseek", configured, available: false, balanceInfos: [], error: "DeepSeek API key/base URL is not configured." };
    }
    try {
      const response = await fetch(`${base}/user/balance`, {
        headers: {
          authorization: `Bearer ${this.config.get<string>("OPENAI_API_KEY") || process.env.OPENAI_API_KEY || ""}`,
          accept: "application/json"
        },
        signal: AbortSignal.timeout(5000)
      });
      const text = await response.text();
      const payload = text ? JSON.parse(text) : {};
      if (!response.ok) {
        const message = payload.error?.message || payload.message || text || `DeepSeek balance API ${response.status}`;
        throw new Error(message);
      }
      return {
        enabled,
        provider: "deepseek",
        configured: true,
        available: Boolean(payload.is_available),
        lastCheckedAt: new Date().toISOString(),
        balanceInfos: normalizeDeepSeekBalanceInfos(payload.balance_infos),
        error: ""
      };
    } catch (error) {
      return {
        enabled,
        provider: "deepseek",
        configured: true,
        available: false,
        lastCheckedAt: new Date().toISOString(),
        balanceInfos: [],
        error: (error as Error).message
      };
    }
  }

  private mysqlUrl() {
    return this.config.get<string>("MYSQL_URL") || this.config.get<string>("LEGACY_MYSQL_URL") || process.env.MYSQL_URL || "";
  }

  private legacyBase() {
    return (this.config.get<string>("LEGACY_API_BASE") || "http://localhost:4173").replace(/\/$/, "");
  }

  private deepSeekApiRoot() {
    const base = (this.config.get<string>("DEEPSEEK_BASE_URL") || this.config.get<string>("OPENAI_BASE_URL") || "https://api.deepseek.com").replace(/\/$/, "");
    return base.replace(/\/v1$/, "");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}

function normalizeDeepSeekBalanceInfos(rows: any) {
  return Array.isArray(rows)
    ? rows.map((row) => ({
        currency: String(row.currency || ""),
        totalBalance: String(row.total_balance ?? ""),
        grantedBalance: String(row.granted_balance ?? ""),
        toppedUpBalance: String(row.topped_up_balance ?? "")
      }))
    : [];
}
