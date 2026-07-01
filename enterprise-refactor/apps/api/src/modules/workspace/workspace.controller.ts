import { Controller, Get } from "@nestjs/common";
import { workspaceFeatures } from "@leap-watch/shared";

@Controller("workspace")
export class WorkspaceController {
  @Get("features")
  getFeatures() {
    return {
      data: workspaceFeatures,
      requestId: crypto.randomUUID()
    };
  }
}
