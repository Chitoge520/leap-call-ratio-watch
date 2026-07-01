import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Card, Input, Radio, Space, Tag } from "antd";
import { Search } from "lucide-react";
import { getOptionsReport, type OptionsReportDto } from "../../api/client";

export function ResearchNotePage() {
  const [market, setMarket] = useState("US");
  const [query, setQuery] = useState("");
  const report = useQuery({ queryKey: ["research-note-report", market], queryFn: () => getOptionsReport(market) });
  const records = useMemo(() => filterRecords(report.data, query), [report.data, query]);

  return (
    <div className="research-note-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Research Notes</p>
          <h2>研究报告</h2>
          <p>基于最新期权异动扫描结果，生成个股研究卡片、资金流解释、交易验证计划和风险清单。</p>
        </div>
        <Radio.Group value={market} onChange={(event) => setMarket(event.target.value)} optionType="button" buttonStyle="solid">
          <Radio.Button value="US">美股</Radio.Button>
          <Radio.Button value="HK">港股</Radio.Button>
        </Radio.Group>
      </header>

      {report.error ? <Alert type="error" showIcon message={(report.error as Error).message} /> : null}
      <Card>
        <Input prefix={<Search size={16} />} allowClear placeholder="搜索代码、名称、主题、热门合约" value={query} onChange={(event) => setQuery(event.target.value)} />
      </Card>

      <section className="research-note-grid">
        {records.map((record) => <ResearchCard key={record.ticker || record.code || record.name} record={record} />)}
      </section>
    </div>
  );
}

function ResearchCard({ record }: { record: Record<string, any> }) {
  const callShare = Number(record.callVolume || 0) / Math.max(Number(record.totalVolume || 0), 1);
  const leapRatio = Number(record.leapRatio || 0);
  const cpRatio = Number(record.cpRatio || 0);
  return (
    <article className="research-note-card">
      <header>
        <div>
          <strong>{record.ticker || record.code}</strong>
          <span>{record.name || record.theme || "-"}</span>
        </div>
        <Tag color={leapRatio >= 0.08 ? "red" : "blue"}>LEAP {leapRatio.toFixed(2)}</Tag>
      </header>
      <p>{buildSummary(record)}</p>
      <div className="research-note-factors">
        <span>C/P {cpRatio.toFixed(2)}</span>
        <span>Call占比 {(callShare * 100).toFixed(1)}%</span>
        <span>权利金 {compact(record.premiumFlow)}</span>
      </div>
      <section>
        <b>验证计划</b>
        <ul>
          <li>观察热门合约 {record.hotContract || "-"} 的 OI 是否继续增长。</li>
          <li>确认正股成交额与价格结构是否同步放大。</li>
          <li>若 C/P 快速回落或板块转弱，降低优先级。</li>
        </ul>
      </section>
      <Space wrap>
        <Tag>{record.theme || "待补主题"}</Tag>
        <Tag>{record.date || "-"}</Tag>
      </Space>
    </article>
  );
}

function filterRecords(report: OptionsReportDto | undefined, query: string) {
  const needle = query.trim().toLowerCase();
  const records = report?.records || [];
  if (!needle) return records;
  return records.filter((record) => `${record.ticker} ${record.code} ${record.name} ${record.theme} ${record.hotContract}`.toLowerCase().includes(needle));
}

function buildSummary(record: Record<string, any>) {
  return `${record.ticker || record.code} 最新期权成交 ${compact(record.totalVolume)}，Call 成交 ${compact(record.callVolume)}，LEAP Call 成交 ${compact(record.leapCallVolume)}，显示远月资金和短线情绪的同步程度。`;
}

function compact(value: unknown) {
  const number = Number(value || 0);
  if (Math.abs(number) >= 1e8) return `${(number / 1e8).toFixed(2)}亿`;
  if (Math.abs(number) >= 1e4) return `${(number / 1e4).toFixed(1)}万`;
  return number ? number.toFixed(0) : "-";
}
