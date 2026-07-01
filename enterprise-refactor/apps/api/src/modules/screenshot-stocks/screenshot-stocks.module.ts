import { Module } from "@nestjs/common";
import { StockPoolModule } from "../stock-pool/stock-pool.module.js";
import { ScreenshotStocksController } from "./screenshot-stocks.controller.js";
import { ScreenshotStocksService } from "./screenshot-stocks.service.js";

@Module({
  imports: [StockPoolModule],
  controllers: [ScreenshotStocksController],
  providers: [ScreenshotStocksService]
})
export class ScreenshotStocksModule {}
