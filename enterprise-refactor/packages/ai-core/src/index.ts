import type { AiFeaturedPoolDraft } from "@leap-watch/market-core";
import type { FeaturedPool } from "@leap-watch/shared";

export interface AiClientConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
}

export interface FeaturedPoolAiInput {
  pool: FeaturedPool;
}

export async function enhanceFeaturedPoolWithAi(
  input: FeaturedPoolAiInput,
  config: AiClientConfig
): Promise<AiFeaturedPoolDraft | null> {
  if (!config.apiKey) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? 30_000);
  try {
    const response = await fetch(`${(config.baseUrl || "https://api.deepseek.com").replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model || "deepseek-chat",
        temperature: 0.15,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: [
              "你是A股盘后复盘助手，只做事实归纳和表达增强。",
              "严禁改写、推测或新增输入中没有的行情数据、股票排名、涨跌幅、成交额、涨停数。",
              "输出严格JSON，不要Markdown。",
              "你的任务是让主线命名、入选逻辑、风险提示和次日验证更像专业盘后复盘。"
            ].join("\n")
          },
          {
            role: "user",
            content: buildFeaturedPoolPrompt(input.pool)
          }
        ]
      })
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`AI request failed ${response.status}: ${text.slice(0, 500)}`);
    const payload = JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }> };
    const content = String(payload.choices?.[0]?.message?.content || "{}").replace(/^```(?:json)?\s*|\s*```$/g, "");
    return normalizeAiDraft(JSON.parse(content));
  } finally {
    clearTimeout(timeout);
  }
}

function buildFeaturedPoolPrompt(pool: FeaturedPool) {
  const compact = {
    meta: pool.meta,
    headline: pool.headline,
    stats: pool.stats,
    notes: pool.notes,
    tracks: pool.tracks,
    groups: pool.groups.map((group) => ({
      title: group.title,
      heatScore: group.heatScore,
      items: group.items.map((item) => ({
        code: item.code,
        name: item.name,
        change: item.change,
        turnover: item.turnover,
        score: item.score,
        tags: item.tags,
        note: item.note
      }))
    })),
    deepList: pool.deepList.map((item) => ({
      code: item.code,
      name: item.name,
      change: item.change,
      turnover: item.turnover,
      score: item.score,
      tags: item.tags,
      note: item.note,
      risk: item.risk,
      nextValidation: item.nextValidation
    }))
  };
  return [
    "请基于以下事实生成精选池解释层增强。",
    "返回JSON格式：",
    '{"headline":"","notes":[{"title":"","text":"","tone":"blue|red|green"}],"tracks":[{"title":"","subtitle":"","evidence":[""]}],"logic":[{"title":"","text":"","evidence":[""]}],"stockNotes":[{"code":"","note":"","rankLogic":"","risk":"","nextValidation":""}]}',
    "要求：",
    "1. 股票code必须来自输入，不得新增股票。",
    "2. 不得修改涨跌幅、成交额、评分、排序。",
    "3. notes 只写3条：大盘概况、核心筛选思路、明日跟踪。",
    "4. stockNotes 只覆盖 deepList 中的股票。",
    `输入事实：${JSON.stringify(compact)}`
  ].join("\n");
}

function normalizeAiDraft(value: unknown): AiFeaturedPoolDraft {
  const input = isObject(value) ? value : {};
  return {
    headline: stringOrUndefined(input.headline),
    notes: array(input.notes).map((item) => ({
      title: stringOrEmpty(item.title),
      text: stringOrEmpty(item.text),
      tone: item.tone === "red" || item.tone === "green" || item.tone === "blue" ? item.tone : undefined
    })),
    tracks: array(input.tracks).map((item) => ({
      title: stringOrEmpty(item.title),
      subtitle: stringOrEmpty(item.subtitle),
      evidence: array(item.evidence).map(String)
    })),
    logic: array(input.logic).map((item) => ({
      title: stringOrEmpty(item.title),
      text: stringOrEmpty(item.text),
      evidence: array(item.evidence).map(String)
    })),
    stockNotes: array(input.stockNotes).map((item) => ({
      code: stringOrEmpty(item.code),
      note: stringOrUndefined(item.note),
      rankLogic: stringOrUndefined(item.rankLogic),
      risk: stringOrUndefined(item.risk),
      nextValidation: stringOrUndefined(item.nextValidation)
    })).filter((item) => item.code)
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function array(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function stringOrEmpty(value: unknown) {
  return typeof value === "string" ? value : "";
}

function stringOrUndefined(value: unknown) {
  return typeof value === "string" && value.trim() ? value : undefined;
}
