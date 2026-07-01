import { Module } from "@nestjs/common";
import { JobsModule } from "../jobs/jobs.module.js";
import { AtrToolController } from "./atr-tool.controller.js";
import { AtrToolService } from "./atr-tool.service.js";

@Module({
  imports: [JobsModule],
  controllers: [AtrToolController],
  providers: [AtrToolService]
})
export class AtrToolModule {}
