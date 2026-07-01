import { Module } from "@nestjs/common";
import { StockPoolController } from "./stock-pool.controller.js";
import { StockPoolRepository } from "./stock-pool.repository.js";
import { StockPoolService } from "./stock-pool.service.js";

@Module({
  controllers: [StockPoolController],
  providers: [StockPoolService, StockPoolRepository],
  exports: [StockPoolService]
})
export class StockPoolModule {}
