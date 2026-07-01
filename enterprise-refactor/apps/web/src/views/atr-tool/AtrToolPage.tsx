import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Form, Input, InputNumber, Select, Space, Table, Tag } from "antd";
import { Activity, Calculator } from "lucide-react";
import { getJob, startAtrToolJob, type AtrToolRequest, type AtrToolResult, type JobDto } from "../../api/client";
import { TushareProgressModal } from "../../components/TushareProgressModal";

const defaultValues: AtrToolRequest = {
  query: "",
  timeframe: "day",
  bars: 240,
  atrPeriod: 14,
  atrMultiplier: 3,
  breakoutWindow: 20,
  takeProfitR: 2,
  maFast: 20,
  maSlow: 60
};

export function AtrToolPage() {
  const [jobId, setJobId] = useState<string | null>(null);
  const [result, setResult] = useState<AtrToolResult | null>(null);
  const [form] = Form.useForm<AtrToolRequest>();
  const run = useMutation({
    mutationFn: startAtrToolJob,
    onSuccess: (data) => setJobId(data.jobId)
  });
  const job = useQuery({
    queryKey: ["jobs", jobId],
    queryFn: () => getJob<AtrToolResult>(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = (query.state.data as JobDto<AtrToolResult> | undefined)?.status;
      return status === "queued" || status === "running" ? 1000 : false;
    }
  });

  useEffect(() => {
    if (job.data?.status === "success" && job.data.result) {
      setResult(job.data.result);
      setJobId(null);
    }
  }, [job.data]);

  return (
    <div className="atr-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">ATR Trailing Stop</p>
          <h2>ATR 止盈止损</h2>
          <p>从 Tushare 拉取 K 线，计算 ATR 移动止损、突破买点、止盈目标和历史信号。</p>
        </div>
      </header>

      {run.error ? <Alert type="error" message={(run.error as Error).message} showIcon /> : null}
      {job.data?.status === "failed" ? <Alert type="error" message={job.data.error || "任务执行失败"} showIcon /> : null}
      <TushareProgressModal open={run.isPending || job.data?.status === "queued" || job.data?.status === "running"} job={job.data} title="正在计算 ATR 止盈止损" />

      <div className="atr-grid">
        <Card>
          <Form form={form} initialValues={defaultValues} layout="vertical" onFinish={(values) => run.mutate({ ...defaultValues, ...values })}>
            <Form.Item label="股票代码或名称" name="query" rules={[{ required: true, message: "请输入股票代码或名称" }]}>
              <Input placeholder="603124.SH / 603124 / 江南新材" />
            </Form.Item>
            <Form.Item label="K线周期" name="timeframe">
              <Select
                options={[
                  { value: "day", label: "日线" },
                  { value: "60min", label: "60分钟" },
                  { value: "30min", label: "30分钟" },
                  { value: "15min", label: "15分钟" },
                  { value: "5min", label: "5分钟" },
                  { value: "1min", label: "1分钟" }
                ]}
              />
            </Form.Item>
            <div className="atr-form-grid">
              <Form.Item label="K线数量" name="bars">
                <InputNumber min={80} max={1000} />
              </Form.Item>
              <Form.Item label="ATR周期" name="atrPeriod">
                <InputNumber min={2} max={60} />
              </Form.Item>
              <Form.Item label="ATR倍数" name="atrMultiplier">
                <InputNumber min={0.5} max={10} step={0.1} />
              </Form.Item>
              <Form.Item label="突破窗口" name="breakoutWindow">
                <InputNumber min={5} max={120} />
              </Form.Item>
              <Form.Item label="止盈R倍数" name="takeProfitR">
                <InputNumber min={0.5} max={10} step={0.1} />
              </Form.Item>
              <Form.Item label="快/慢均线" className="atr-ma-field">
                <Space.Compact>
                  <Form.Item name="maFast" noStyle>
                    <InputNumber min={3} max={120} />
                  </Form.Item>
                  <Form.Item name="maSlow" noStyle>
                    <InputNumber min={10} max={250} />
                  </Form.Item>
                </Space.Compact>
              </Form.Item>
            </div>
            <Button block icon={<Calculator size={16} />} loading={run.isPending || job.data?.status === "running"} type="primary" htmlType="submit">
              生成买卖点
            </Button>
          </Form>
        </Card>

        <Card>
          {result ? <AtrSummary result={result} /> : <EmptyState />}
        </Card>
      </div>

      {result ? (
        <>
          <Card title="历史买卖点">
            <Table dataSource={(result.trades || []).slice().reverse()} pagination={{ pageSize: 8 }} rowKey={(_, index) => String(index)} columns={tradeColumns} />
          </Card>
          <Card title="最近 K 线指标">
            <Table dataSource={(result.bars || []).slice(-40).reverse()} pagination={{ pageSize: 10 }} rowKey={(_, index) => String(index)} columns={barColumns} />
          </Card>
        </>
      ) : null}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="atr-empty">
      <Activity size={34} />
      <strong>等待生成 ATR 计划</strong>
      <p>输入股票后会展示当前动作、观察买点、建议止损、建议止盈、历史信号和最近 K 线指标。</p>
    </div>
  );
}

function AtrSummary({ result }: { result: AtrToolResult }) {
  const stock = result.stock || {};
  const summary = result.summary || {};
  const action = summary.action || {};
  return (
    <div className="atr-summary">
      <div>
        <p className="eyebrow">{stock.tsCode || "-"}</p>
        <h3>{stock.name || "-"}</h3>
        <p>{stock.industry || stock.market || "-"} · {summary.trendState || "-"}</p>
      </div>
      <Tag color={actionTone(action.state)}>{action.label || "等待"}</Tag>
      <p>{action.message || "-"}</p>
      <section className="atr-metrics-native">
        <Metric label="最新收盘" value={formatPrice(summary.latestClose)} />
        <Metric label="ATR" value={`${formatPrice(summary.atr)} (${formatPct(summary.atrPct)})`} />
        <Metric label="观察买点" value={formatPrice(summary.buyTrigger)} />
        <Metric label="建议止损" value={formatPrice(summary.suggestedStop)} />
        <Metric label="建议止盈" value={formatPrice(summary.suggestedTarget)} />
        <Metric label="周期" value={String(result.timeframe || "-")} />
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

const tradeColumns = [
  { title: "时间", dataIndex: "datetime" },
  { title: "类型", dataIndex: "type", render: (value: string) => <Tag color={value === "buy" ? "green" : value === "sell" ? "red" : "gold"}>{tradeType(value)}</Tag> },
  { title: "价格", dataIndex: "price", render: formatPrice },
  { title: "原因", dataIndex: "reason" },
  { title: "止损", dataIndex: "stop", render: formatPrice },
  { title: "止盈/收益", render: (_: unknown, row: Record<string, any>) => row.target ? formatPrice(row.target) : row.returnPct !== undefined ? formatPct(row.returnPct) : "-" }
];

const barColumns = [
  { title: "时间", dataIndex: "datetime" },
  { title: "收盘", dataIndex: "close", render: formatPrice },
  { title: "ATR", dataIndex: "atr", render: formatPrice },
  { title: "MA快", dataIndex: "maFast", render: formatPrice },
  { title: "MA慢", dataIndex: "maSlow", render: formatPrice },
  { title: "TR", dataIndex: "tr", render: formatPrice }
];

function actionTone(value?: string) {
  if (value === "hold" || value === "buy_watch") return "green";
  if (value === "extended") return "gold";
  return "default";
}

function tradeType(value?: string) {
  if (value === "buy") return "买入";
  if (value === "sell") return "止损";
  if (value === "take_profit") return "止盈";
  return value || "-";
}

function formatPrice(value: unknown) {
  const number = Number(value || 0);
  return number ? number.toFixed(3) : "-";
}

function formatPct(value: unknown) {
  const number = Number(value || 0);
  return `${number >= 0 ? "+" : ""}${number.toFixed(2)}%`;
}
