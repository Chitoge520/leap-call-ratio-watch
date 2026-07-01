import { Controller, Get, Query } from "@nestjs/common";
import { StockReviewService } from "./stock-review.service.js";

@Controller("research-stock-review")
export class StockReviewController {
  constructor(private readonly service: StockReviewService) {}

  @Get()
  build(@Query("codes") codes = "") {
    return this.service.build(codes);
  }
}
