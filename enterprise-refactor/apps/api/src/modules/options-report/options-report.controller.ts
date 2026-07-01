import { Controller, Get, Query } from "@nestjs/common";
import { OptionsReportService } from "./options-report.service.js";

@Controller()
export class OptionsReportController {
  constructor(private readonly service: OptionsReportService) {}

  @Get("report")
  report(@Query("market") market = "US", @Query("date") date?: string, @Query("generatedAt") generatedAt?: string) {
    return this.service.report({ market, date, generatedAt });
  }

  @Get("reports")
  reports() {
    return this.service.reports();
  }
}
