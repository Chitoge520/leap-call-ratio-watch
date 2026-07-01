import { All, Controller, Req, Res } from "@nestjs/common";
import { LegacyBridgeService } from "./legacy-bridge.service.js";

@Controller()
export class LegacyBridgeController {
  constructor(private readonly bridge: LegacyBridgeService) {}

  @All("*")
  async forward(@Req() request: any, @Res() response: any) {
    if (!this.bridge.shouldHandle(request)) {
      response.status(404).json({ error: "Route not found in enterprise API." });
      return;
    }
    await this.bridge.forward(request, response);
  }
}
