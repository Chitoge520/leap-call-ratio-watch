import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, DatePicker, Empty, List, Space, Tag } from "antd";
import { RefreshCcw } from "lucide-react";
import { getResearchBriefLatest, listResearchBriefHistory, type ResearchBriefDto } from "../../api/client";

export function ResearchBriefPage() {
  const [date, setDate] = useState<string | undefined>();
  const brief = useQuery({ queryKey: ["research-brief", "latest"], queryFn: getResearchBriefLatest });
  const history = useQuery({ queryKey: ["research-brief", "history", date], queryFn: () => listResearchBriefHistory(date) });

  return (
    <div className="brief-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Research Brief</p>
          <h2>{brief.data?.title || "主线内参"}</h2>
          <p>{brief.data?.coreSummary || brief.data?.alert || "聚合 Datayes 研报、研究库和候选股，生成主线内参。"}</p>
        </div>
        <div className="head-actions">
          <Button icon={<RefreshCcw size={16} />} loading={brief.isFetching} onClick={() => brief.refetch()}>
            刷新
          </Button>
        </div>
      </header>

      {brief.error ? <Alert type="error" message={(brief.error as Error).message} showIcon /> : null}
      {brief.data ? <BriefContent brief={brief.data} /> : brief.isLoading ? null : <Empty description="暂无主线内参" />}

      <Card title="历史内参">
        <div className="brief-history-toolbar">
          <DatePicker onChange={(_, value) => setDate(Array.isArray(value) ? value[0] : value || undefined)} />
          <Button onClick={() => history.refetch()}>查询</Button>
        </div>
        <List
          dataSource={history.data?.records || []}
          loading={history.isLoading}
          renderItem={(item) => (
            <List.Item>
              <List.Item.Meta title={`${item.title || "主线内参"} · ${item.briefDate}`} description={item.coreSummary} />
              <Space>
                <Tag>{item.status}</Tag>
                <Tag>{item.reportCount} 研报</Tag>
                <Tag>{item.stockCount} 股票</Tag>
              </Space>
            </List.Item>
          )}
        />
      </Card>
    </div>
  );
}

function BriefContent({ brief }: { brief: ResearchBriefDto }) {
  const themes = brief.mainThemes?.length ? brief.mainThemes : brief.themes || [];
  return (
    <>
      <section className="brief-metrics">
        {(brief.metrics || []).slice(0, 6).map((item, index) => (
          <article key={`${item.label}-${index}`}>
            <strong>{item.value || "-"}</strong>
            <span>{item.label || "-"}</span>
            <small>{item.note || ""}</small>
          </article>
        ))}
      </section>

      <div className="brief-grid">
        <Card title="主线主题">
          <div className="brief-card-list">
            {themes.slice(0, 8).map((item, index) => (
              <article key={item.theme || item.title || index}>
                <strong>{item.theme || item.title || item.name || `主题 ${index + 1}`}</strong>
                <p>{item.summary || item.logic || item.reason || item.description || "-"}</p>
                <small>{item.evidence || item.signal || item.note || ""}</small>
              </article>
            ))}
          </div>
        </Card>
        <Card title="跟踪方向">
          <div className="brief-card-list">
            {(brief.trackingDirections || brief.quickScans || []).slice(0, 8).map((item, index) => (
              <article key={item.title || item.name || index}>
                <strong>{item.title || item.name || item.direction || `方向 ${index + 1}`}</strong>
                <p>{item.summary || item.reason || item.action || "-"}</p>
              </article>
            ))}
          </div>
        </Card>
      </div>

      <Card title="候选股">
        <div className="brief-candidate-grid">
          {(brief.topCandidates || []).slice(0, 12).map((item, index) => (
            <article key={item.code || item.tsCode || index}>
              <strong>{item.name || "-"} {item.code || item.tsCode || ""}</strong>
              <Tag>{item.theme || item.industry || "候选"}</Tag>
              <p>{item.reason || item.coreLogic || item.note || "-"}</p>
            </article>
          ))}
        </div>
      </Card>

      <Card title="来源">
        <Space wrap>
          {(brief.sources || brief.hotReports || []).slice(0, 20).map((item, index) => (
            <Tag key={item.title || index}>{item.title || item.name || item.broker || `来源 ${index + 1}`}</Tag>
          ))}
        </Space>
      </Card>
    </>
  );
}
