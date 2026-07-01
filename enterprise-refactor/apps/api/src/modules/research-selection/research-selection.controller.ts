import { Body, Controller, Get, Post, Query, UploadedFiles, UseInterceptors } from "@nestjs/common";
import { AnyFilesInterceptor } from "@nestjs/platform-express";
import { ResearchSelectionService } from "./research-selection.service.js";

@Controller()
export class ResearchSelectionController {
  constructor(private readonly service: ResearchSelectionService) {}

  @Get("research-reports")
  reports(@Query("limit") limit?: string) {
    return this.service.reports(limit);
  }

  @Post("research-reports/import")
  importDirectory(@Body() body: { directory?: string }) {
    return this.service.importDirectory(body?.directory);
  }

  @Post("research-reports/upload")
  @UseInterceptors(AnyFilesInterceptor())
  upload(@UploadedFiles() files: Array<{ originalname: string; buffer: Buffer; mimetype?: string }>) {
    return this.service.upload(files || []);
  }

  @Get("research-selection/latest")
  latest() {
    return this.service.latest();
  }

  @Post("research-selection/run")
  run() {
    return this.service.run(false);
  }

  @Post("research-selection/run-ai")
  runAi() {
    return this.service.run(true);
  }

  @Get("research-kline")
  kline(@Query("ts_code") tsCode: string, @Query("days") days?: string) {
    return this.service.kline(tsCode, days);
  }
}
