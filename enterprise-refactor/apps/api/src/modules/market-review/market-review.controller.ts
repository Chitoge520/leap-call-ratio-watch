import { Body, Controller, Get, Post } from "@nestjs/common";
import { MarketReviewService } from "./market-review.service.js";

interface RunMarketReviewBody {
  date?: string;
}

@Controller("market-review")
export class MarketReviewController {
  constructor(private readonly service: MarketReviewService) {}

  @Get("latest")
  getLatest() {
    return this.service.getLatest();
  }

  @Post("run")
  run(@Body() body: RunMarketReviewBody) {
    return this.service.run(body?.date);
  }

  @Post("run-job")
  runJob(@Body() body: RunMarketReviewBody) {
    return this.service.runJob(body?.date);
  }
}
