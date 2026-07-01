import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Database,
  FileSearch,
  Gauge,
  History,
  LayoutDashboard,
  Radar,
  RefreshCw,
  ScrollText,
  Settings,
  SquareStack
} from "lucide-react";
import { useMemo, useState } from "react";
import { workspaceFeatures, type WorkspaceFeature } from "@leap-watch/shared";
import { FeaturedPoolPage } from "../views/featured-pool/FeaturedPoolPage";
import { InfoRadarPage } from "../views/info-radar/InfoRadarPage";
import { MarketReviewPage } from "../views/market-review/MarketReviewPage";
import { ModuleMigrationPage } from "../views/module/ModuleMigrationPage";
import { StockPoolPage } from "../views/stock-pool/StockPoolPage";
import { AtrToolPage } from "../views/atr-tool/AtrToolPage";
import { StockReviewPage } from "../views/stock-review/StockReviewPage";
import { ResearchBriefPage } from "../views/research-brief/ResearchBriefPage";
import { OptionsDashboardPage } from "../views/options-dashboard/OptionsDashboardPage";
import { ResearchNotePage } from "../views/research-note/ResearchNotePage";
import { OpsPage } from "../views/ops/OpsPage";
import { HistoryPage } from "../views/history/HistoryPage";
import { DatayesPage } from "../views/datayes/DatayesPage";
import { ResearchSelectionPage } from "../views/research-selection/ResearchSelectionPage";
import { ScreenshotStocksPage } from "../views/screenshot-stocks/ScreenshotStocksPage";

const iconMap = {
  featuredPool: LayoutDashboard,
  optionsDashboard: Activity,
  researchNote: BookOpen,
  cnReview: BarChart3,
  researchSelection: FileSearch,
  researchBrief: ScrollText,
  stockReview: SquareStack,
  screenshotStocks: Bot,
  stockPool: Database,
  atrTool: Gauge,
  infoRadar: Radar,
  datayes: FileSearch,
  history: History,
  ops: Settings
};

const nativePages = {
  featuredPool: FeaturedPoolPage,
  cnReview: MarketReviewPage,
  infoRadar: InfoRadarPage,
  stockPool: StockPoolPage,
  atrTool: AtrToolPage,
  stockReview: StockReviewPage,
  researchBrief: ResearchBriefPage,
  optionsDashboard: OptionsDashboardPage,
  researchNote: ResearchNotePage,
  ops: OpsPage,
  history: HistoryPage,
  datayes: DatayesPage,
  researchSelection: ResearchSelectionPage,
  screenshotStocks: ScreenshotStocksPage
};

export function App() {
  const [activeKey, setActiveKey] = useState("featuredPool");
  const activeFeature = useMemo(
    () => workspaceFeatures.find((feature) => feature.key === activeKey) || workspaceFeatures[0],
    [activeKey]
  );
  const NativePage = nativePages[activeFeature.key as keyof typeof nativePages];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">LW</div>
          <div>
            <h1>Leap Watch</h1>
            <p>企业级 A 股投研工作台</p>
          </div>
        </div>
        <nav className="nav">
          {workspaceFeatures.map((feature) => {
            const Icon = iconMap[feature.key as keyof typeof iconMap] || RefreshCw;
            return (
              <button className={feature.key === activeKey ? "active" : ""} key={feature.key} onClick={() => setActiveKey(feature.key)}>
                <Icon size={18} />
                {feature.title}
                <span className={`status-dot ${feature.status}`} />
              </button>
            );
          })}
        </nav>
      </aside>
      <main className="main">
        {NativePage ? <NativePage /> : <ModuleMigrationPage feature={activeFeature as WorkspaceFeature} />}
      </main>
    </div>
  );
}
