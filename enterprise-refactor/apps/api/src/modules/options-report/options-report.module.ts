import { Module } from "@nestjs/common";
import { OptionsReportController } from "./options-report.controller.js";
import { OptionsReportService } from "./options-report.service.js";

@Module({
  controllers: [OptionsReportController],
  providers: [OptionsReportService]
})
export class OptionsReportModule {}
