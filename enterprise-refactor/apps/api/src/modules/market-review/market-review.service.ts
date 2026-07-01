import { Injectable } from "@nestjs/common";
import { MarketReviewRepository } from "./market-review.repository.js";
import { JobsService, type JobProgressPatch } from "../jobs/jobs.service.js";

@Injectable()
export class MarketReviewService {
  constructor(
    private readonly repo: MarketReviewRepository,
    private readonly jobs: JobsService
  ) {}

  async getLatest() {
    const review = await this.repo.readLatest();
    return envelope(normalizeReview(review));
  }

  async run(date?: string) {
    const review = await this.repo.runAndRead(date);
    return envelope(normalizeReview(review));
  }

  runJob(date?: string) {
    const job = this.jobs.create("market-review.run", async (update) => this.runWithProgress(date, update));
    return envelope({ jobId: job.id });
  }

  private async runWithProgress(date: string | undefined, update: (patch: JobProgressPatch) => void) {
    update({ progress: 5, stage: "准备执行 A股复盘脚本", log: "准备执行 A股复盘脚本" });
    const review = await this.repo.runAndRead(date, update);
    update({ progress: 92, stage: "标准化复盘结果", log: "Tushare 数据已生成，正在整理前端数据结构" });
    return normalizeReview(review);
  }
}

function normalizeReview(review: Record<string, any>) {
  const summary = review.summary || {};
  const themes = Array.isArray(review.themes) ? review.themes.filter((item: any) => cleanText(item?.theme)) : [];
  const strategyCandidates = Array.isArray(review.strategyCandidates) ? review.strategyCandidates : [];
  return {
    generatedAt: review.generatedAt,
    source: review.source,
    summary,
    indices: review.indices || [],
    indexStructure: review.indexStructure || null,
    reviewMode: review.reviewMode || [],
    themes: themes.slice(0, 16),
    leaders: review.leaders || [],
    activeTurnover: review.activeTurnover || [],
    strategyCandidates: strategyCandidates.slice(0, 30),
    playbook: review.playbook || {},
    dataGaps: review.dataGaps || [],
    metrics: {
      tradeDate: summary.reviewDate || summary.tradeDate || "-",
      marketState: summary.marketState || "-",
      emotionScore: Number(summary.emotionScore || 0),
      stockCoverage: Number(summary.stockCoverage || 0),
      upRatio: Number(summary.upRatio || 0),
      limitUp: Number(summary.limitUp || 0),
      limitDown: Number(summary.limitDown || 0),
      totalTurnover: Number(summary.totalTurnover || 0),
      medianChangeRate: Number(summary.medianChangeRate || 0),
      topTheme: cleanText(themes[0]?.theme) || "-"
    }
  };
}

function envelope<T>(data: T) {
  return {
    data,
    requestId: crypto.randomUUID()
  };
}

function cleanText(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text || /^(nan|null|undefined|none)$/i.test(text)) return "";
  return text;
}
