import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { FeaturedPoolModule } from "./featured-pool/featured-pool.module.js";
import { HealthModule } from "./health/health.module.js";
import { WorkspaceModule } from "./workspace/workspace.module.js";
import { LegacyBridgeModule } from "./legacy-bridge/legacy-bridge.module.js";
import { MarketReviewModule } from "./market-review/market-review.module.js";
import { InfoRadarModule } from "./info-radar/info-radar.module.js";
import { StockPoolModule } from "./stock-pool/stock-pool.module.js";
import { JobsModule } from "./jobs/jobs.module.js";
import { AtrToolModule } from "./atr-tool/atr-tool.module.js";
import { StockReviewModule } from "./stock-review/stock-review.module.js";
import { ResearchBriefModule } from "./research-brief/research-brief.module.js";
import { OptionsReportModule } from "./options-report/options-report.module.js";
import { OpsModule } from "./ops/ops.module.js";
import { HistoryModule } from "./history/history.module.js";
import { DatayesModule } from "./datayes/datayes.module.js";
import { ResearchSelectionModule } from "./research-selection/research-selection.module.js";
import { ScreenshotStocksModule } from "./screenshot-stocks/screenshot-stocks.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env", "../.env", "../../.env", "../../../.env"] }),
    HealthModule,
    JobsModule,
    FeaturedPoolModule,
    MarketReviewModule,
    InfoRadarModule,
    StockPoolModule,
    AtrToolModule,
    StockReviewModule,
    ResearchBriefModule,
    OptionsReportModule,
    OpsModule,
    HistoryModule,
    DatayesModule,
    ResearchSelectionModule,
    ScreenshotStocksModule,
    WorkspaceModule,
    LegacyBridgeModule
  ]
})
export class AppModule {}
