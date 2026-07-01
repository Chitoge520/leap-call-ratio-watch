import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Checkbox, DatePicker, Empty, Select, Spin } from "antd";
import { BrainCircuit, RefreshCcw, Search } from "lucide-react";
import type { FeaturedPool, FeaturedStockCard, FeaturedStockGroup } from "@leap-watch/shared";
import { getJob, getLatestFeaturedPool, startFeaturedPoolJob, type JobDto } from "../../api/client";
import { TushareProgressModal } from "../../components/TushareProgressModal";

export function FeaturedPoolPage() {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [useAi, setUseAi] = useState(true);
  const [date, setDate] = useState<string | undefined>();
  const [jobId, setJobId] = useState<string | null>(null);
  const client = useQueryClient();
  const latest = useQuery({ queryKey: ["featured-pool", "latest"], queryFn: getLatestFeaturedPool });
  const run = useMutation({
    mutationFn: () => startFeaturedPoolJob({ date, ai: useAi }),
    onSuccess: (data) => {
      setJobId(data.jobId);
    }
  });
  const job = useQuery({
    queryKey: ["jobs", jobId],
    queryFn: () => getJob<FeaturedPool>(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = (query.state.data as JobDto<FeaturedPool> | undefined)?.status;
      return status === "queued" || status === "running" ? 1000 : false;
    }
  });
  useEffect(() => {
    if (job.data?.status === "success" && job.data.result) {
      client.setQueryData(["featured-pool", "latest"], job.data.result);
      setJobId(null);
    }
  }, [client, job.data]);
  const pool = latest.data;
  const currentPool = job.data?.status === "success" && job.data.result ? job.data.result : pool;
  const filteredGroups = useMemo(() => filterGroups(currentPool, query, group), [currentPool, query, group]);

  return (
    <div className="featured-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Featured Pool</p>
          <h2>精选筛选池</h2>
          <p>基于 Tushare 行情、市场宽度、主题热度、成交额和可选大模型解释增强。</p>
        </div>
        <div className="head-actions">
          <DatePicker onChange={(_, value) => setDate(Array.isArray(value) ? value[0] : value || undefined)} />
          <Checkbox checked={useAi} onChange={(event) => setUseAi(event.target.checked)}>
            AI增强
          </Checkbox>
          <Button icon={<RefreshCcw size={16} />} loading={run.isPending} type="primary" onClick={() => run.mutate()}>
            重新生成
          </Button>
        </div>
      </header>

      {(latest.isLoading || run.isPending) && !pool ? <Spin fullscreen /> : null}
      {latest.error ? <Alert type="error" message={(latest.error as Error).message} showIcon /> : null}
      {run.error ? <Alert type="error" message={(run.error as Error).message} showIcon /> : null}
      {job.data?.status === "failed" ? <Alert type="error" message={job.data.error || "任务执行失败"} showIcon /> : null}
      <TushareProgressModal open={run.isPending || job.data?.status === "queued" || job.data?.status === "running"} job={job.data} title="正在生成精选池" />
      {currentPool ? (
        <>
          <Hero pool={currentPool} query={query} group={group} setQuery={setQuery} setGroup={setGroup} />
          <MarketSection pool={currentPool} />
          <GroupsSection groups={filteredGroups} />
          <LogicSection pool={currentPool} />
          <DeepList stocks={filterStocks(currentPool.deepList, query, group)} />
        </>
      ) : (
        <Empty description="暂无精选池数据" />
      )}
    </div>
  );
}

function Hero(props: {
  pool: FeaturedPool;
  query: string;
  group: string;
  setQuery: (value: string) => void;
  setGroup: (value: string) => void;
}) {
  const options = props.pool.groups.map((item) => ({ value: item.title, label: item.title }));
  return (
    <section className="featured-hero">
      <div>
        <p className="eyebrow">精选筛选池</p>
        <h3>{props.pool.headline}</h3>
        <p>
          {props.pool.dateLabel} · {props.pool.meta.source} · AI {aiStatusText(props.pool.meta.aiStatus)}
        </p>
      </div>
      <div className="featured-controls">
        <label className="search-box">
          <Search size={16} />
          <input value={props.query} placeholder="搜索股票/代码/题材" onChange={(event) => props.setQuery(event.target.value)} />
        </label>
        <Select allowClear value={props.group || undefined} placeholder="全部板块" options={options} onChange={(value) => props.setGroup(value || "")} />
      </div>
    </section>
  );
}

function MarketSection({ pool }: { pool: FeaturedPool }) {
  return (
    <section className="featured-section">
      <h3>1. 今日行情复盘与入选逻辑 - {pool.dateLabel}</h3>
      <div className="featured-stat-grid">
        {pool.stats.map((stat) => (
          <article className={stat.tone} key={stat.label}>
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
            {stat.help ? <small>{stat.help}</small> : null}
          </article>
        ))}
      </div>
      {pool.notes.map((note) => (
        <div className={`featured-note ${note.tone}`} key={note.title}>
          <strong>{note.title}：</strong>
          {note.text}
        </div>
      ))}
      <div className="featured-track-grid">
        {pool.tracks.map((track) => (
          <article className={track.tone} key={track.title}>
            <strong>{track.title}</strong>
            <p>{track.subtitle}</p>
            <small>{track.evidence.join(" · ")}</small>
          </article>
        ))}
      </div>
      <div className="featured-blackboard">
        <strong>确认逻辑后的操作框架</strong>
        <p>只跟踪成交额有效放大、板块内有联动、次日不破关键均线的个股；若高开低走且板块掉队，降低优先级。</p>
      </div>
    </section>
  );
}

function GroupsSection({ groups }: { groups: FeaturedStockGroup[] }) {
  return (
    <section className="featured-section">
      <h3>2. 板块分类梳理（动态标的）</h3>
      {!groups.length ? <Empty description="没有匹配的股票" /> : null}
      {groups.map((item) => (
        <section className="featured-group" key={item.title}>
          <h4>
            {item.title}
            <span>热度 {item.heatScore}</span>
          </h4>
          <p>{item.summary}</p>
          <div className="featured-card-grid">
            {item.items.map((stock) => (
              <StockCard group={item.title} key={stock.code} stock={stock} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}

function LogicSection({ pool }: { pool: FeaturedPool }) {
  return (
    <section className="featured-section">
      <h3>3. 概念 - 逻辑深度挖掘</h3>
      <div className="featured-insight">主线由实际热度、成交额、涨停数量、上涨占比和领涨股共同决定。大模型只负责解释归纳，不改动事实排名。</div>
      <div className="featured-logic-list">
        {pool.logic.map((item) => (
          <article key={item.title}>
            <b>{item.title}</b>
            <p>{item.text}</p>
            <small>{item.evidence.join(" · ")}</small>
          </article>
        ))}
      </div>
    </section>
  );
}

function DeepList({ stocks }: { stocks: FeaturedStockCard[] }) {
  return (
    <section className="featured-section">
      <h3>4. 精选池深度点评（动态强势股）</h3>
      <div className="featured-deep-list">
        {stocks.map((stock) => (
          <article key={stock.code}>
            <header>
              <strong>
                {stock.name}（{stock.code}）
              </strong>
              <span>
                {stock.price} · {stock.change} · {stock.turnover}
              </span>
            </header>
            <p>
              <b>核心逻辑：</b>
              {stock.note}
            </p>
            <p>
              <b>排序依据：</b>
              {stock.rankLogic}
            </p>
            <p>
              <b>风险：</b>
              {stock.risk}
            </p>
            <p>
              <b>次日验证：</b>
              {stock.nextValidation}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

function StockCard({ stock, group }: { stock: FeaturedStockCard; group: string }) {
  return (
    <article className="featured-stock-card">
      <div>
        <strong>
          {stock.name} {stock.code}
        </strong>
        <span>{stock.change}</span>
      </div>
      <p>{stock.note}</p>
      <small>
        {group} · {stock.turnover} · 评分 {stock.score}
      </small>
      <footer>{stock.tags.map((tag) => <em key={tag}>{tag}</em>)}</footer>
    </article>
  );
}

function filterGroups(pool: FeaturedPool | undefined, query: string, group: string) {
  if (!pool) return [];
  return pool.groups
    .filter((item) => !group || item.title === group)
    .map((item) => ({ ...item, items: filterStocks(item.items, query, group) }))
    .filter((item) => item.items.length);
}

function filterStocks(stocks: FeaturedStockCard[], query: string, group: string) {
  const needle = query.trim().toLowerCase();
  return stocks.filter((stock) => {
    const text = `${group} ${stock.code} ${stock.name} ${stock.tags.join(" ")} ${stock.note}`.toLowerCase();
    return !needle || text.includes(needle);
  });
}

function aiStatusText(status: FeaturedPool["meta"]["aiStatus"]) {
  const map = { disabled: "关闭", success: "已增强", failed: "失败，使用规则版", skipped: "未配置" };
  return map[status] || status;
}
