import { Body, Controller, Post } from "@nestjs/common";
import { AtrToolService, type AtrToolRequest } from "./atr-tool.service.js";

@Controller("atr-trailing-stop")
export class AtrToolController {
  constructor(private readonly service: AtrToolService) {}

  @Post()
  run(@Body() body: AtrToolRequest) {
    return this.service.run(body);
  }

  @Post("run-job")
  runJob(@Body() body: AtrToolRequest) {
    return this.service.runJob(body);
  }
}
