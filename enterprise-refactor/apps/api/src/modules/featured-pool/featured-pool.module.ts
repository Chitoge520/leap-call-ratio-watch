import { Module } from "@nestjs/common";
import { FeaturedPoolController } from "./featured-pool.controller.js";
import { FeaturedPoolService } from "./featured-pool.service.js";
import { LegacyCnReviewRepository } from "./legacy-cn-review.repository.js";
import { JobsModule } from "../jobs/jobs.module.js";

@Module({
  imports: [JobsModule],
  controllers: [FeaturedPoolController],
  providers: [FeaturedPoolService, LegacyCnReviewRepository]
})
export class FeaturedPoolModule {}
