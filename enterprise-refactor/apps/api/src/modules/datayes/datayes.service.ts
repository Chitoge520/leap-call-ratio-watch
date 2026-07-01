import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

@Injectable()
export class DatayesService {
  constructor(private readonly config: ConfigService) {}

  async run(body: Record<string, unknown>) {
    const [runner, briefCore] = await Promise.all([this.importModule("scripts/datayes-python-run.mjs"), this.importModule("scripts/research-brief-core.mjs")]);
    const result = await runner.runDatayesPythonCrawler(body);
    const brief = await briefCore.buildResearchBrief();
    return envelope({ ...result, brief });
  }

  async collectorScript(query: Record<string, string>) {
    const mod = await this.importModule("scripts/datayes-collector.mjs");
    const script = mod.buildDatayesCollectorScript({
      keywords: query.keywords || "",
      limit: query.limit || 8,
      scrollRounds: query.scrollRounds || 5,
      crawlDelayMs: query.crawlDelayMs || 900,
      endpoint: `${this.publicBase()}/api/datayes/receive-pdf`,
      finishEndpoint: `${this.publicBase()}/api/datayes/finish`
    });
    return envelope({ script });
  }

  private importModule(file: string) {
    return import(pathToFileURL(resolve(this.legacyRoot(), file)).href);
  }

  private legacyRoot() {
    const configured = this.config.get<string>("LEGACY_PROJECT_ROOT");
    if (configured) return resolve(configured);
    const candidates = [resolve(process.cwd(), ".."), resolve(process.cwd(), "../.."), resolve(process.cwd(), "../../..")];
    return candidates.find((item) => existsSync(resolve(item, "scripts/datayes-python-run.mjs"))) || resolve(process.cwd(), "..");
  }

  private publicBase() {
    return (this.config.get<string>("PUBLIC_API_BASE") || "http://localhost:4174").replace(/\/$/, "");
  }
}

function envelope<T>(data: T) {
  return { data, requestId: crypto.randomUUID() };
}
