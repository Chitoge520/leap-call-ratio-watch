---
name: serenity-bottleneck-stock-analysis
description: Analyze A-share or US stocks with a Serenity-inspired supply-chain bottleneck framework. Use for stock research, theme or sector leader comparison, upstream/downstream decomposition, AI infrastructure and semiconductor analysis, research-report synthesis, catalyst review, moat validation, or when a user asks for "瓶颈猎人", Serenity, 白毛股神, 产业链卡位, 隐形冠军, or bottleneck-based stock selection.
---

# Serenity Bottleneck Stock Analysis

Use the article's useful research process without copying its unverified performance claims, biography, positions, targets, or risk tolerance. Read [evidence-validation.md](references/evidence-validation.md) when factual provenance or the original article matters.

## Workflow

1. Lock the supplied facts before reasoning.
   - Treat local Tushare, 同花顺 concept/industry mappings, filings, reports, and market data as authoritative for their own fields.
   - Do not change the stock list, concept, sector, price trend, or financial values unless the task explicitly asks for data correction and a better source is available.
2. Start from the downstream demand unit.
   - Name the product, customer workload, capacity expansion, or regulation creating demand.
   - Draw the shortest auditable chain from demand to the analyzed company.
3. Identify the candidate bottleneck.
   - Test physical necessity, supply concentration, qualification time, expansion lead time, substitution difficulty, customer switching cost, and value captured per system.
   - Reject a bottleneck label supported only by concept membership, social popularity, or a rising share price.
4. Build a three-layer evidence stack.
   - Primary: filings, exchange announcements, patents, standards, customer/vendor releases, tender/order data, official product specifications.
   - Independent: sell-side reports, industry associations, technical papers, reputable specialist research.
   - Market signals: price/volume, valuation, fund flows, options, social discussion. Use these as timing or sentiment evidence, never as proof of a moat.
5. Test monetization and timing.
   - Separate technical feasibility, customer qualification, volume shipment, revenue recognition, margin impact, and cash conversion.
   - State the next observable catalyst and an expected verification window; do not invent dates.
6. Run the bear case.
   - Check route substitution, customer self-supply, competitor capacity, price erosion, capex burden, customer concentration, regulation/export controls, liquidity, and valuation compression.
7. Compare candidates on consistent dimensions.
   - Score evidence strength, bottleneck necessity, scarcity, monetization visibility, catalyst observability, valuation/liquidity, and invalidation risk.
   - A small market cap or possible acquisition is optional upside, not evidence of quality.
8. Produce an auditable conclusion.
   - Output `confirmed facts`, `reasoned inferences`, `unverified claims`, `missing evidence`, `catalysts`, `invalidation conditions`, and `next research actions`.
   - Use calibrated labels: confirmed / probable / possible / unsupported.

## Guardrails

- Do not claim that a company is a leader merely because it belongs to a hot theme.
- Do not infer orders, market share, yield, capacity, patents, customers, or acquisition probability without evidence.
- Do not treat a technical bottleneck as an investable bottleneck until revenue and valuation transmission are tested.
- Do not copy Serenity's reported concentration, leverage, drawdown tolerance, or holding period into a recommendation.
- Do not use the original article's quoted returns or price targets as validated facts.
- Keep investment conclusions conditional and expose disconfirming evidence.

## Runtime Prompt

Applications calling an external LLM must inject [model-prompt.md](references/model-prompt.md) into the system prompt. This is the compact execution contract for DeepSeek and other models.
