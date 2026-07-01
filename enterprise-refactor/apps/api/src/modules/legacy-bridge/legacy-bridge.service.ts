import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

const NATIVE_PREFIXES = [
  "/api/health",
  "/api/featured-pool",
  "/api/market-review",
  "/api/info-radar",
  "/api/screenshot-stock-pool",
  "/api/atr-trailing-stop",
  "/api/research-stock-review",
  "/api/research-brief",
  "/api/report",
  "/api/reports",
  "/api/ops",
  "/api/history",
  "/api/datayes/hot-reports/run",
  "/api/datayes/collector-script",
  "/api/research-reports",
  "/api/research-selection",
  "/api/research-kline",
  "/api/screenshot-stocks",
  "/api/workspace"
];

@Injectable()
export class LegacyBridgeService {
  constructor(private readonly config: ConfigService) {}

  shouldHandle(request: LegacyRequest) {
    const path = request.originalUrl || request.url;
    if (!path.startsWith("/api/")) return false;
    return !NATIVE_PREFIXES.some((prefix) => path.startsWith(prefix));
  }

  async forward(request: LegacyRequest, response: LegacyResponse) {
    const legacyBase = (this.config.get<string>("LEGACY_API_BASE") || "http://localhost:4173").replace(/\/$/, "");
    const target = `${legacyBase}${request.originalUrl || request.url}`;
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) {
      if (!value || key.toLowerCase() === "host" || key.toLowerCase() === "content-length") continue;
      headers.set(key, Array.isArray(value) ? value.join(",") : String(value));
    }
    const method = request.method.toUpperCase();
    const body = method === "GET" || method === "HEAD" ? undefined : await readRawBody(request);
    const upstream = await fetch(target, { method, headers, body });
    response.status(upstream.status);
    upstream.headers.forEach((value, key) => {
      if (!["content-encoding", "transfer-encoding", "connection"].includes(key.toLowerCase())) {
        response.setHeader(key, value);
      }
    });
    const buffer = Buffer.from(await upstream.arrayBuffer());
    response.send(buffer);
  }
}

function readRawBody(request: LegacyRequest) {
  const knownBody = request.body;
  if (knownBody && typeof knownBody === "object" && Object.keys(knownBody).length) {
    return Buffer.from(JSON.stringify(knownBody));
  }
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

interface LegacyRequest {
  originalUrl?: string;
  url: string;
  method: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  on(event: "data", callback: (chunk: Buffer | string) => void): void;
  on(event: "end", callback: () => void): void;
  on(event: "error", callback: (error: Error) => void): void;
}

interface LegacyResponse {
  status(code: number): LegacyResponse;
  setHeader(name: string, value: string): void;
  send(body: Buffer): void;
}
