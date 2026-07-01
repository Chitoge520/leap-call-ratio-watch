import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, DatePicker, Empty, Progress, Table, Tag } from "antd";
import { RefreshCcw } from "lucide-react";
import { getJob, getLatestMarketReview, startMarketReviewJob, type JobDto, type MarketReviewDto } from "../../api/client";
import { TushareProgressModal } from "../../components/TushareProgressModal";

export function MarketReviewPage() {
  const [date, setDate] = useState<string | undefined>();
  const [jobId, setJobId] = useState<string | null>(null);
  const client = useQueryClient();
  const latest = useQuery({ queryKey: ["market-review", "latest"], queryFn: getLatestMarketReview });
  const run = useMutation({
    mutationFn: () => startMarketReviewJob({ date }),
    onSuccess: (data) => setJobId(data.jobId)
  });
  const job = useQuery({
    queryKey: ["jobs", jobId],
    queryFn: () => getJob<MarketReviewDto>(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = (query.state.data as JobDto<MarketReviewDto> | undefined)?.status;
      return status === "queued" || status === "running" ? 1000 : false;
    }
  });
  useEffect(() => {
    if (job.data?.status === "success" && job.data.result) {
      client.setQueryData(["market-review", "latest"], job.data.result);
      setJobId(null);
    }
  }, [client, job.data]);
  const review = job.data?.status === "success" && job.data.result ? job.data.result : latest.data;

  return (
    <div className="market-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">A-share Market Review</p>
          <h2>A股全面复盘</h2>
          <p>基于 Tushare 日行情、指数结构、市场宽度、主题热度和策略候选生成。</p>
        </div>
        <div className="head-actions">
          <DatePicker onChange={(_, value) => setDate(Array.isArray(value) ? value[0] : value || undefined)} />
          <Button icon={<RefreshCcw size={16} />} loading={run.isPending} type="primary" onClick={() => run.mutate()}>
            重新生成
          </Button>
        </div>
      </header>

      {latest.error ? <Alert type="error" message={(latest.error as Error).message} showIcon /> : null}
      {run.error ? <Alert type="error" message={(run.error as Error).message} showIcon /> : null}
      {job.data?.status === "failed" ? <Alert type="error" message={job.data.error || "任务执行失败"} showIcon /> : null}
      <TushareProgressModal open={run.isPending || job.data?.status === "queued" || job.data?.status === "running"} job={job.data} title="正在生成 A股复盘" />
      {review ? (
        <>
          <MarketHero review={review} />
          <IndexAndThemes review={review} />
          <StrategyTable review={review} />
          <ReviewMode review={review} />
        </>
      ) : (
        <Empty description="暂无A股复盘数据" />
      )}
    </div>
  );
}

function MarketHero({ review }: { review: MarketReviewDto }) {
  const metrics = review.metrics;
  return (
    <section className="market-hero">
      <div>
        <p className="eyebrow">{review.source || "tushare"}</p>
        <h3>
          {metrics.marketState} · 主线 {metrics.topTheme}
        </h3>
        <p>
          交易日 {metrics.tradeDate} · 覆盖 {metrics.stockCoverage} 只 · 生成 {formatTime(review.generatedAt)}
        </p>
      </div>
      <div className="emotion-meter">
        <Progress type="circle" percent={metrics.emotionScore} size={92} strokeColor={metrics.emotionScore >= 60 ? "#b9413d" : "#1a8a57"} />
        <span>情绪温度</span>
      </div>
      <div className="market-metrics">
        <Metric label="上涨占比" value={`${(metrics.upRatio * 100).toFixed(1)}%`} tone={metrics.upRatio >= 0.5 ? "red" : "green"} />
        <Metric label="涨停/跌停" value={`${metrics.limitUp}/${metrics.limitDown}`} tone="red" />
        <Metric label="成交额" value={formatMoney(metrics.totalTurnover)} tone="ink" />
        <Metric label="中位涨跌" value={formatSigned(metrics.medianChangeRate)} tone={metrics.medianChangeRate >= 0 ? "red" : "green"} />
      </div>
    </section>
  );
}

function IndexAndThemes({ review }: { review: MarketReviewDto }) {
  return (
    <div className="market-grid">
      <section className="featured-section">
        <h3>指数结构</h3>
        <div className="index-grid">
          {review.indices.map((item) => (
            <article key={item.code}>
              <strong>{item.name}</strong>
              <span>{formatPrice(item.lastPrice)}</span>
              <em className={Number(item.changeRate || 0) >= 0 ? "red-text" : "green-text"}>{formatSigned(item.changeRate)}</em>
            </article>
          ))}
        </div>
      </section>
      <section className="featured-section">
        <h3>主题热度</h3>
        <div className="theme-list">
          {review.themes.slice(0, 10).map((item) => (
            <article key={item.theme}>
              <div>
                <strong>{item.theme}</strong>
                <span>热度 {item.heatScore}</span>
              </div>
              <p>
                均涨幅 {formatSigned(item.averageChangeRate)} · 上涨占比 {(Number(item.breadth || 0) * 100).toFixed(1)}% · 成交额 {formatMoney(item.turnover)}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function StrategyTable({ review }: { review: MarketReviewDto }) {
  return (
    <section className="featured-section">
      <h3>策略候选榜</h3>
      <Table
        dataSource={review.strategyCandidates}
        pagination={{ pageSize: 8 }}
        rowKey={(row) => row.code}
        size="middle"
        columns={[
          { title: "代码", dataIndex: "code", render: (value, row) => <strong>{row.name} {value}</strong> },
          { title: "主题", dataIndex: "theme" },
          { title: "行业", dataIndex: "industry" },
          { title: "涨跌幅", dataIndex: "changeRate", render: (value) => <span className={Number(value || 0) >= 0 ? "red-text" : "green-text"}>{formatSigned(value)}</span> },
          { title: "成交额", dataIndex: "turnover", render: formatMoney },
          { title: "评分", dataIndex: "totalScore", render: (value) => <Tag color={Number(value || 0) >= 70 ? "red" : "gold"}>{Number(value || 0).toFixed(1)}</Tag> },
          { title: "动作", dataIndex: "actionState" }
        ]}
      />
    </section>
  );
}

function ReviewMode({ review }: { review: MarketReviewDto }) {
  return (
    <section className="featured-section">
      <h3>复盘框架</h3>
      <div className="review-mode-list">
        {review.reviewMode.map((item) => (
          <article key={item.section}>
            <strong>{item.section}</strong>
            <p>{item.conclusion}</p>
            <small>{item.evidence}</small>
          </article>
        ))}
      </div>
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <article className={tone}>
      <strong>{value}</strong>
      <span>{label}</span>
    </article>
  );
}

function formatMoney(value: unknown) {
  const n = Number(value || 0);
  if (!n) return "-";
  if (Math.abs(n) >= 1e12) return `${(n / 1e12).toFixed(2)}万亿`;
  if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  return n.toFixed(0);
}

function formatSigned(value: unknown) {
  const n = Number(value || 0);
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
}

function formatPrice(value: unknown) {
  const n = Number(value || 0);
  return n ? n.toFixed(2) : "-";
}

function formatTime(value?: string) {
  return value ? String(value).slice(0, 19).replace("T", " ") : "-";
}
