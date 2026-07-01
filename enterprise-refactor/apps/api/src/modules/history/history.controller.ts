import { Controller, Get, Query } from "@nestjs/common";
import { HistoryService } from "./history.service.js";

@Controller("history")
export class HistoryController {
  constructor(private readonly service: HistoryService) {}

  @Get()
  ticker(@Query("ticker") ticker = "") {
    return this.service.ticker(ticker);
  }
}
