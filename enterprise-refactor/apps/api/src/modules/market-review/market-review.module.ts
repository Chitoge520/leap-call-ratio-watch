import { Module } from "@nestjs/common";
import { MarketReviewController } from "./market-review.controller.js";
import { MarketReviewService } from "./market-review.service.js";
import { MarketReviewRepository } from "./market-review.repository.js";
import { JobsModule } from "../jobs/jobs.module.js";

@Module({
  imports: [JobsModule],
  controllers: [MarketReviewController],
  providers: [MarketReviewService, MarketReviewRepository],
  exports: [MarketReviewService]
})
export class MarketReviewModule {}
