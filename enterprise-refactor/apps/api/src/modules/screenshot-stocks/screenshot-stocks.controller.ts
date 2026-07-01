import { Body, Controller, Get, Post, Query, Res, UploadedFiles, UseInterceptors } from "@nestjs/common";
import { AnyFilesInterceptor } from "@nestjs/platform-express";
import { ScreenshotStocksService } from "./screenshot-stocks.service.js";

@Controller("screenshot-stocks")
export class ScreenshotStocksController {
  constructor(private readonly service: ScreenshotStocksService) {}

  @Post("analyze")
  @UseInterceptors(AnyFilesInterceptor())
  analyze(@Body() body: Record<string, unknown>, @UploadedFiles() files: Array<{ originalname: string; buffer: Buffer; mimetype?: string }>) {
    return this.service.analyze(body, files || []);
  }

  @Post("agent")
  agent(@Body() body: Record<string, unknown>) {
    return this.service.agent(body);
  }

  @Post("export-excel")
  async exportExcel(@Body() body: Record<string, any>, @Res() response: any) {
    await this.sendExcel(body, response);
  }

  @Get("export-excel")
  async exportExcelByQuery(@Query("payload") payload: string, @Res() response: any) {
    const body = payload ? JSON.parse(payload) : {};
    await this.sendExcel(body, response);
  }

  private async sendExcel(body: Record<string, any>, response: any) {
    const output = await this.service.exportExcel(body);
    response.setHeader("content-type", "application/vnd.ms-excel; charset=utf-8");
    response.setHeader("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(output.fileName)}`);
    response.setHeader("cache-control", "no-store");
    response.send(output.content);
  }
}
