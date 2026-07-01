import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InfoRadarRepository } from "./info-radar.repository.js";

@Injectable()
export class InfoRadarService {
  constructor(
    private readonly repo: InfoRadarRepository,
    private readonly config: ConfigService
  ) {}

  async metrics() {
    return envelope(await this.repo.metrics());
  }

  async sources() {
    return envelope(await this.repo.sources());
  }

  async items(query: Record<string, string>) {
    return envelope(await this.repo.items(query));
  }

  async item(id: string) {
    return envelope(await this.repo.item(Number(id)));
  }

  async collect(limit = 12) {
    return envelope(await this.forwardLegacy("/api/info-radar/collect", { limit }));
  }

  async translate(limit = 40) {
    return envelope(await this.forwardLegacy("/api/info-radar/translate", { limit }));
  }

  private async forwardLegacy(path: string, body: unknown) {
    const base = (this.config.get<string>("LEGACY_API_BASE") || "http://localhost:4173").replace(/\/$/, "");
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || payload?.message || `Legacy request failed: ${response.status}`);
    return payload;
  }
}

function envelope<T>(data: T) {
  return {
    data,
    requestId: crypto.randomUUID()
  };
}
