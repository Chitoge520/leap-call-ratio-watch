import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

@Injectable()
export class StockReviewService {
  constructor(private readonly config: ConfigService) {}

  async build(codes: string) {
    const mod = await import(pathToFileURL(resolve(this.legacyRoot(), "scripts/research-brief-core.mjs")).href);
    const result = await mod.buildStockReview(splitCodes(codes));
    return { data: normalizeReview(result), requestId: crypto.randomUUID() };
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "scripts/research-brief-core.mjs"))) || resolve(process.cwd(), "..");
  }
}

function splitCodes(value: string) {
  return String(value || "")
    .split(/[\s,，;；]+/)
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 5);
}

function normalizeReview(result: Record<string, any>) {
  return {
    ...result,
    cards: Array.isArray(result.cards) ? result.cards : [],
    chain: Array.isArray(result.chain) ? result.chain : [],
    comparison: Array.isArray(result.comparison) ? result.comparison : [],
    qna: Array.isArray(result.qna) ? result.qna : [],
    priority: Array.isArray(result.priority) ? result.priority : [],
    risks: Array.isArray(result.risks) ? result.risks : []
  };
}
