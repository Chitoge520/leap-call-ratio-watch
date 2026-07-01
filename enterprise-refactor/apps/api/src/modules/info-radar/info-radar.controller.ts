import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { InfoRadarService } from "./info-radar.service.js";

@Controller("info-radar")
export class InfoRadarController {
  constructor(private readonly service: InfoRadarService) {}

  @Get("metrics")
  metrics() {
    return this.service.metrics();
  }

  @Get("sources")
  sources() {
    return this.service.sources();
  }

  @Get("items")
  items(@Query() query: Record<string, string>) {
    return this.service.items(query);
  }

  @Get("items/:id")
  item(@Param("id") id: string) {
    return this.service.item(id);
  }

  @Post("collect")
  collect(@Body() body: { limit?: number }) {
    return this.service.collect(body?.limit);
  }

  @Post("translate")
  translate(@Body() body: { limit?: number }) {
    return this.service.translate(body?.limit);
  }
}
