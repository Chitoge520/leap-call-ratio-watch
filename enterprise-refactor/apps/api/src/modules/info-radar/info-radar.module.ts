import { Module } from "@nestjs/common";
import { InfoRadarController } from "./info-radar.controller.js";
import { InfoRadarService } from "./info-radar.service.js";
import { InfoRadarRepository } from "./info-radar.repository.js";

@Module({
  controllers: [InfoRadarController],
  providers: [InfoRadarService, InfoRadarRepository]
})
export class InfoRadarModule {}
