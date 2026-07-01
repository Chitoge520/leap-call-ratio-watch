import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Input, Table, Tag } from "antd";
import { Search } from "lucide-react";
import { getTickerHistory } from "../../api/client";

export function HistoryPage() {
  const [ticker, setTicker] = useState("AAPL");
  const [submitted, setSubmitted] = useState("AAPL");
  const history = useQuery({
    queryKey: ["ticker-history", submitted],
    queryFn: () => getTickerHistory(submitted),
    enabled: Boolean(submitted)
  });

  return (
    <div className="history-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">History</p>
          <h2>历史/回测</h2>
          <p>查询个股历史期权异动信号；回测模块当前保留为后续迁移项。</p>
        </div>
      </header>
      <Card>
        <div className="history-toolbar">
          <Input value={ticker} prefix={<Search size={16} />} placeholder="AAPL / TSLA / 00700" onChange={(event) => setTicker(event.target.value.toUpperCase())} />
          <Button type="primary" onClick={() => setSubmitted(ticker)}>
            查询
          </Button>
        </div>
      </Card>
      {history.error ? <Alert type="error" showIcon message={(history.error as Error).message} /> : null}
      <Card title={`${submitted} 历史信号`}>
        <Table dataSource={history.data?.history || []} loading={history.isLoading} rowKey={(_, index) => String(index)} pagination={{ pageSize: 12 }} columns={columns} />
      </Card>
    </div>
  );
}

const columns = [
  { title: "日期", dataIndex: "reportDate", render: (value: unknown, row: Record<string, any>) => value || String(row.generatedAt || "").slice(0, 10) },
  { title: "名称", dataIndex: "name" },
  { title: "评分", dataIndex: "score", render: (value: unknown) => <Tag color={Number(value || 0) >= 75 ? "red" : "blue"}>{Number(value || 0).toFixed(0)}</Tag> },
  { title: "C/P", dataIndex: "cpRatio", render: (value: unknown) => Number(value || 0).toFixed(2) },
  { title: "LEAP", dataIndex: "leapRatio", render: (value: unknown) => Number(value || 0).toFixed(2) },
  { title: "总成交", dataIndex: "totalVolume", render: compact },
  { title: "权利金", dataIndex: "premiumFlow", render: compact },
  { title: "热门合约", dataIndex: "hotContract", render: (value: string) => <Tag>{value || "-"}</Tag> }
];

function compact(value: unknown) {
  const number = Number(value || 0);
  if (Math.abs(number) >= 1e8) return `${(number / 1e8).toFixed(2)}亿`;
  if (Math.abs(number) >= 1e4) return `${(number / 1e4).toFixed(1)}万`;
  return number ? number.toFixed(0) : "-";
}
