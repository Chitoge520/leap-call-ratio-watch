import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDatayesCollectorScript } from "./datayes-collector.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)).replace(/[\\/]$/, "");
const keywords = process.argv.slice(2).join(" ");
const script = buildDatayesCollectorScript({
  keywords,
  limit: Number(process.env.DATAYES_REPORT_LIMIT || 8),
  endpoint: process.env.DATAYES_RECEIVE_ENDPOINT || "http://localhost:4173/api/datayes/receive-pdf"
});
const outDir = path.join(root, "data", "research-briefs");
await mkdir(outDir, { recursive: true });
const outPath = path.join(outDir, "datayes-collector.js");
await writeFile(outPath, `${script}\n`, "utf8");
console.log(`Datayes collector script written: ${outPath}`);
