import { Body, Controller, Delete, Get, Param, Post, Query, Res } from "@nestjs/common";
import { StockPoolService, type SaveStockPoolInput } from "./stock-pool.service.js";

@Controller("screenshot-stock-pool")
export class StockPoolController {
  constructor(private readonly service: StockPoolService) {}

  @Get()
  list(@Query() query: { q?: string; limit?: string }) {
    return this.service.list(query.q, query.limit);
  }

  @Post()
  save(@Body() body: SaveStockPoolInput) {
    return this.service.save(body);
  }

  @Delete(":tsCode")
  remove(@Param("tsCode") tsCode: string) {
    return this.service.remove(tsCode);
  }

  @Get("export-excel")
  async exportExcel(@Query() query: { q?: string; limit?: string }, @Res() response: DownloadResponse) {
    const file = await this.service.exportExcel(query.q, query.limit);
    response.setHeader("content-type", "application/vnd.ms-excel; charset=utf-8");
    response.setHeader("content-disposition", `attachment; filename="${file.fileName}"`);
    response.send(file.content);
  }
}

interface DownloadResponse {
  setHeader(name: string, value: string): void;
  send(body: string): void;
}
