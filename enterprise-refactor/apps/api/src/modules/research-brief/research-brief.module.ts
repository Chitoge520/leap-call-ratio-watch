import { Module } from "@nestjs/common";
import { ResearchBriefController } from "./research-brief.controller.js";
import { ResearchBriefService } from "./research-brief.service.js";

@Module({
  controllers: [ResearchBriefController],
  providers: [ResearchBriefService]
})
export class ResearchBriefModule {}
