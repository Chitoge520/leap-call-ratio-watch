import { Module } from "@nestjs/common";
import { StockReviewController } from "./stock-review.controller.js";
import { StockReviewService } from "./stock-review.service.js";

@Module({
  controllers: [StockReviewController],
  providers: [StockReviewService]
})
export class StockReviewModule {}
