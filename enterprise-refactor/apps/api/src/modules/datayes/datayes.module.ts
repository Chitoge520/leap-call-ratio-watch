import { Module } from "@nestjs/common";
import { DatayesController } from "./datayes.controller.js";
import { DatayesService } from "./datayes.service.js";

@Module({
  controllers: [DatayesController],
  providers: [DatayesService]
})
export class DatayesModule {}
