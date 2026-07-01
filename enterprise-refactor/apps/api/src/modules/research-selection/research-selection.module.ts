import { Module } from "@nestjs/common";
import { ResearchSelectionController } from "./research-selection.controller.js";
import { ResearchSelectionService } from "./research-selection.service.js";

@Module({
  controllers: [ResearchSelectionController],
  providers: [ResearchSelectionService]
})
export class ResearchSelectionModule {}
