import { Module } from "@nestjs/common";
import { LegacyBridgeController } from "./legacy-bridge.controller.js";
import { LegacyBridgeService } from "./legacy-bridge.service.js";

@Module({
  controllers: [LegacyBridgeController],
  providers: [LegacyBridgeService]
})
export class LegacyBridgeModule {}
