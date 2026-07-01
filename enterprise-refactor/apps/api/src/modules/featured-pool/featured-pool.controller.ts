import { Body, Controller, Get, Post } from "@nestjs/common";
import type { RunFeaturedPoolRequest } from "@leap-watch/shared";
import { FeaturedPoolService } from "./featured-pool.service.js";

@Controller("featured-pool")
export class FeaturedPoolController {
  constructor(private readonly service: FeaturedPoolService) {}

  @Get("latest")
  getLatest() {
    return this.service.getLatest();
  }

  @Post("run")
  run(@Body() body: RunFeaturedPoolRequest) {
    return this.service.run(body);
  }

  @Post("run-job")
  runJob(@Body() body: RunFeaturedPoolRequest) {
    return this.service.runJob(body);
  }
}
