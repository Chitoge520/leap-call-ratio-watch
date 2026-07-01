import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { enhanceFeaturedPoolWithAi } from "@leap-watch/ai-core";
import { buildFeaturedPoolFromReview } from "@leap-watch/market-core";
import type { ApiEnvelope, FeaturedPool, RunFeaturedPoolRequest } from "@leap-watch/shared";
import { LegacyCnReviewRepository } from "./legacy-cn-review.repository.js";
import { JobsService, type JobProgressPatch } from "../jobs/jobs.service.js";

@Injectable()
export class FeaturedPoolService {
  private readonly logger = new Logger(FeaturedPoolService.name);

  constructor(
    private readonly repo: LegacyCnReviewRepository,
    private readonly config: ConfigService,
    private readonly jobs: JobsService
  ) {}

  async getLatest(): Promise<ApiEnvelope<FeaturedPool>> {
    const review = await this.repo.readLatest();
    const pool = await this.buildPool(review, { ai: false });
    return envelope(pool);
  }

  async run(input: RunFeaturedPoolRequest): Promise<ApiEnvelope<FeaturedPool>> {
    const review = await this.repo.runAndRead(input.date);
    const pool = await this.buildPool(review, { ai: input.ai !== false });
    return envelope(pool);
  }

  runJob(input: RunFeaturedPoolRequest) {
    const job = this.jobs.create("featured-pool.run", async (update) => this.runWithProgress(input, update));
    return envelope({ jobId: job.id });
  }

  private async runWithProgress(input: RunFeaturedPoolRequest, update: (patch: JobProgressPatch) => void) {
    update({ progress: 5, stage: "准备生成精选池", log: "准备执行 Tushare A股复盘脚本" });
    const review = await this.repo.runAndRead(input.date, update);
    update({ progress: 82, stage: "构建精选池规则结果", log: "Tushare 数据已生成，正在计算精选池" });
    return this.buildPool(review, { ai: input.ai !== false }, update);
  }

  private async buildPool(
    review: Awaited<ReturnType<LegacyCnReviewRepository["readLatest"]>>,
    options: { ai: boolean },
    update?: (patch: JobProgressPatch) => void
  ) {
    const base = buildFeaturedPoolFromReview(review);
    if (!options.ai) return base;
    try {
      update?.({ progress: 90, stage: "调用大模型增强解释", log: "规则结果已完成，正在调用大模型生成解释" });
      const draft = await enhanceFeaturedPoolWithAi(
        { pool: base },
        {
          apiKey: this.config.get<string>("OPENAI_API_KEY"),
          baseUrl: this.config.get<string>("OPENAI_BASE_URL"),
          model: this.config.get<string>("FEATURED_POOL_AI_MODEL"),
          timeoutMs: 30_000
        }
      );
      const enhanced = buildFeaturedPoolFromReview(review, draft);
      update?.({ progress: 96, stage: "合并 AI 解释", log: "大模型解释已返回，正在合并结果" });
      enhanced.meta.aiStatus = draft ? "success" : "skipped";
      enhanced.meta.aiModel = this.config.get<string>("FEATURED_POOL_AI_MODEL");
      return enhanced;
    } catch (error) {
      this.logger.warn(`Featured pool AI enhancement failed: ${(error as Error).message}`);
      base.meta.aiStatus = "failed";
      base.meta.dataGaps = [...base.meta.dataGaps, `AI增强失败：${(error as Error).message}`];
      return base;
    }
  }
}

function envelope<T>(data: T): ApiEnvelope<T> {
  return {
    data,
    requestId: crypto.randomUUID()
  };
}
