import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { DatayesService } from "./datayes.service.js";

@Controller("datayes")
export class DatayesController {
  constructor(private readonly service: DatayesService) {}

  @Post("hot-reports/run")
  run(@Body() body: Record<string, unknown>) {
    return this.service.run(body);
  }

  @Get("collector-script")
  script(@Query() query: Record<string, string>) {
    return this.service.collectorScript(query);
  }
}
