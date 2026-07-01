import { Controller, Get, Param } from "@nestjs/common";
import { JobsService } from "./jobs.service.js";

@Controller("jobs")
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get(":id")
  get(@Param("id") id: string) {
    return {
      data: this.jobs.get(id),
      requestId: crypto.randomUUID()
    };
  }
}
