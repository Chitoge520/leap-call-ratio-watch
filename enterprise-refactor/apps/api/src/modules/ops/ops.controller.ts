import { Controller, Get } from "@nestjs/common";
import { OpsService } from "./ops.service.js";

@Controller("ops")
export class OpsController {
  constructor(private readonly service: OpsService) {}

  @Get("status")
  status() {
    return this.service.status();
  }
}
