import { Controller, Delete, Get, Param, Query } from "@nestjs/common";
import { ResearchBriefService } from "./research-brief.service.js";

@Controller("research-brief")
export class ResearchBriefController {
  constructor(private readonly service: ResearchBriefService) {}

  @Get("latest")
  latest() {
    return this.service.latest();
  }

  @Get("history")
  history(@Query("date") date?: string) {
    return this.service.history(date);
  }

  @Get("history/:id")
  detail(@Param("id") id: string) {
    return this.service.detail(id);
  }

  @Delete("history/:id")
  remove(@Param("id") id: string) {
    return this.service.remove(id);
  }
}
