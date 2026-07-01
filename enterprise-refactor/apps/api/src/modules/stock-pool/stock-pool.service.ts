import { Injectable } from "@nestjs/common";
import { StockPoolRepository, type StockPoolRow, type StockPoolUpsert } from "./stock-pool.repository.js";

export interface SaveStockPoolInput extends StockPoolUpsert {}

@Injectable()
export class StockPoolService {
  constructor(private readonly repo: StockPoolRepository) {}

  async list(query = "", limit?: string | number) {
    const stocks = await this.repo.list(query, Number(limit || 500));
    return envelope({ stocks, summary: summarize(stocks) });
  }

  async save(input: SaveStockPoolInput) {
    const stock = await this.repo.upsert({ ...input, source: input.source || "manual" });
    return envelope({ stock });
  }

  async remove(tsCode: string) {
    const normalized = await this.repo.remove(tsCode);
    return envelope({ ok: true, tsCode: normalized });
  }

  async exportExcel(query = "", limit?: string | number) {
    const stocks = await this.repo.list(query, Number(limit || 5000));
    const rows = stocks.map((stock) => ({
      代码: stock.tsCode,
      名称: stock.name,
      题材: stock.theme,
      板块: stock.sector,
      标签: stock.tags,
      备注: stock.note,
      来源: stock.source,
      更新时间: stock.updatedAt,
      最近分析: stock.lastAnalyzedAt
    }));
    return {
      fileName: `stock-pool-${new Date().toISOString().slice(0, 10)}.xls`,
      content: buildExcelHtml("股票池库", rows, [
        ["导出时间", new Date().toLocaleString("zh-CN", { hour12: false })],
        ["搜索过滤", query],
        ["记录数量", stocks.length]
      ])
    };
  }
}

function summarize(stocks: StockPoolRow[]) {
  const byTheme = countBy(stocks.map((item) => item.theme).filter(Boolean));
  const bySource = countBy(stocks.map((item) => item.source || "manual"));
  return {
    total: stocks.length,
    themeCount: Object.keys(byTheme).length,
    topThemes: Object.entries(byTheme)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([theme, count]) => ({ theme, count })),
    sources: bySource
  };
}

function countBy(values: string[]) {
  return values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
}

function envelope<T>(data: T) {
  return {
    data,
    requestId: crypto.randomUUID()
  };
}

function buildExcelHtml(title: string, rows: Record<string, unknown>[], meta: Array<[string, unknown]>) {
  const headers = rows[0] ? Object.keys(rows[0]) : ["代码", "名称", "题材", "板块", "标签", "备注", "来源", "更新时间", "最近分析"];
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><style>td,th{border:1px solid #999;padding:6px;}table{border-collapse:collapse;}</style></head>
<body>
  <h2>${escapeHtml(title)}</h2>
  <table>${meta.map(([key, value]) => `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(value)}</td></tr>`).join("")}</table>
  <br />
  <table>
    <thead><tr>${headers.map((item) => `<th>${escapeHtml(item)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${headers.map((key) => `<td>${escapeHtml(row[key])}</td>`).join("")}</tr>`).join("")}</tbody>
  </table>
</body>
</html>`;
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
