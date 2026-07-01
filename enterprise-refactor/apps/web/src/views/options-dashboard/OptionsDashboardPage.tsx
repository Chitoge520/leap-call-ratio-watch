import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Card, Radio, Table, Tag } from "antd";
import { getOptionsReport, type OptionsReportDto } from "../../api/client";

export function OptionsDashboardPage() {
  const [market, setMarket] = useState("US");
  const report = useQuery({ queryKey: ["options-report", market], queryFn: () => getOptionsReport(market) });

  return (
    <div className="options-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Options Flow Dashboard</p>
          <h2>期权异常榜</h2>
          <p>读取最新扫描报告，展示 LEAP Call Ratio、C/P、权利金流和热门合约。</p>
        </div>
        <Radio.Group value={market} onChange={(event) => setMarket(event.target.value)} optionType="button" buttonStyle="solid">
          <Radio.Button value="US">美股</Radio.Button>
          <Radio.Button value="HK">港股</Radio.Button>
        </Radio.Group>
      </header>

      {report.error ? <Alert type="error" message={(report.error as Error).message} showIcon /> : null}
      {report.data ? <OptionsContent report={report.data} /> : null}
    </div>
  );
}

function OptionsContent({ report }: { report: OptionsReportDto }) {
  const metrics = report.metrics || { total: 0, avgLeapRatio: 0, avgCpRatio: 0, strongSignals: 0, totalOptionVolume: 0 };
  return (
    <>
      <section className="options-metrics">
        <Metric label="样本数" value={String(metrics.total)} />
        <Metric label="强信号" value={String(metrics.strongSignals)} />
        <Metric label="平均 LEAP" value={metrics.avgLeapRatio.toFixed(2)} />
        <Metric label="平均 C/P" value={metrics.avgCpRatio.toFixed(2)} />
        <Metric label="总期权成交" value={compact(metrics.totalOptionVolume)} />
      </section>
      <Card title={`最新报告 · ${formatTime(report.generatedAt)} · ${report.source || "-"}`}>
        <Table dataSource={report.records || []} loading={false} rowKey={(row) => row.ticker || row.code || row.name} pagination={{ pageSize: 10 }} columns={columns} />
      </Card>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article>
      <strong>{value}</strong>
      <span>{label}</span>
    </article>
  );
}

const columns = [
  {
    title: "标的",
    render: (_: unknown, row: Record<string, any>) => (
      <div>
        <strong>{row.ticker || row.code}</strong>
        <p className="table-subtitle">{row.name || row.theme || "-"}</p>
      </div>
    )
  },
  { title: "C/P", dataIndex: "cpRatio", width: 90, render: (value: unknown) => Number(value || 0).toFixed(2) },
  { title: "LEAP", dataIndex: "leapRatio", width: 90, render: (value: unknown) => Number(value || 0).toFixed(2) },
  { title: "Call成交", dataIndex: "callVolume", render: compact },
  { title: "总成交", dataIndex: "totalVolume", render: compact },
  { title: "权利金流", dataIndex: "premiumFlow", render: compact },
  { title: "热门合约", dataIndex: "hotContract", render: (value: string) => <Tag>{value || "-"}</Tag> }
];

function compact(value: unknown) {
  const number = Number(value || 0);
  if (Math.abs(number) >= 1e8) return `${(number / 1e8).toFixed(2)}亿`;
  if (Math.abs(number) >= 1e4) return `${(number / 1e4).toFixed(1)}万`;
  return number ? number.toFixed(0) : "-";
}

function formatTime(value?: string) {
  return value ? String(value).slice(0, 19).replace("T", " ") : "-";
}
