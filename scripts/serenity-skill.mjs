import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const promptPath = fileURLToPath(new URL("../.codex/skills/serenity-bottleneck-stock-analysis/references/model-prompt.md", import.meta.url));
let cachedPrompt = "";

export function getSerenityBottleneckPrompt() {
  if (!cachedPrompt) cachedPrompt = readFileSync(promptPath, "utf8").trim();
  return cachedPrompt;
}
