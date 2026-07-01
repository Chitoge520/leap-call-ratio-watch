---
name: research-report-stock-extractor
description: Use this skill when extracting A-share stock candidates from Chinese sell-side research reports, especially when hard-coded keyword rules miss company mentions or confuse disclaimers with investable stocks. The workflow uses an LLM to structure report evidence, then validates every company against an A-share ts_code mapping before producing candidates.
---

# Research Report Stock Extractor

Use this workflow for研报驱动选股: turn PDF report text into explainable A-share candidates.

## Workflow

1. Extract text locally first. Repair common PDF mojibake before model calls.
2. Build compact report snippets instead of sending full reports:
   - Prefer sections around `投资建议`, `建议关注`, `相关标的`, `相关公司`, `产业链`, `价格`, `供需`, `订单`, `产能`, `壁垒`.
   - Exclude `免责声明`, `评级说明`, `分析师声明`, `资料来源`, addresses, emails, and phone lines.
3. Ask the model to output strict JSON only.
4. Validate every returned company against the local A-share stock map:
   - Keep only rows that map to `ts_code`.
   - Resolve aliases by exact name, normalized name, or explicit `ts_code`.
   - Reject broker/research firms when they only appear as issuer/source.
5. Persist candidates with evidence excerpts, four-layer logic, and model status.

## Required JSON Shape

```json
{
  "themes": [{"theme": "半导体", "reason": "AI电源和SiC需求共振"}],
  "candidates": [
    {
      "name": "天岳先进",
      "tsCode": "688234.SH",
      "theme": "半导体",
      "industry": "SiC衬底",
      "chainSegment": "上游衬底材料",
      "priceLogic": "6英寸价格反弹，8英寸止跌企稳并小幅上涨",
      "barrierReason": "衬底是SiC产业链核心上游，客户认证和良率壁垒高",
      "evidence": [
        {"reportId": 4, "excerpt": "建议关注方向：SiC衬底：天岳先进..."}
      ],
      "confidence": 0.82
    }
  ]
}
```

## Guardrails

- Do not treat report publishers, analysts, rating explanations, disclaimers, or source citations as candidates.
- Do not create candidates from generic nouns such as `材料`, `生产`, `重点`, `市场表现`.
- Do not invent companies absent from evidence.
- If a company cannot be mapped to an A-share `ts_code`, keep it out of the final candidate pool and record it only as a dropped entity if needed.
- Evidence must quote or paraphrase a concrete report span and include its `reportId`.

