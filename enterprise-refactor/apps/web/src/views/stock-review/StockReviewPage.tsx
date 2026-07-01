import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Empty, Input, Space, Table, Tag } from "antd";
import { RefreshCcw, Search } from "lucide-react";
import { getStockReview, type StockReviewDto } from "../../api/client";

const defaultCodes = "002937.SZ 603269.SH 003018.SZ";

export function StockReviewPage() {
  const [codes, setCodes] = useState(defaultCodes);
  const [submitted, setSubmitted] = useState(defaultCodes);
  const review = useQuery({
    queryKey: ["stock-review", submitted],
    queryFn: () => getStockReview(submitted),
    enabled: Boolean(submitted)
  });

  return (
    <div className="stock-review-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Joint Stock Review</p>
          <h2>{review.data?.title || "联合投研复盘"}</h2>
          <p>{review.data?.summary || "输入 2-5 只股票，自动汇总研报证据、产业链卡位和交易验证。"}</p>
        </div>
      </header>

      <Card>
        <div className="stock-review-toolbar">
          <Input value={codes} prefix={<Search size={16} />} placeholder="002937.SZ 603269.SH 003018.SZ" onChange={(event) => setCodes(event.target.value)} />
          <Button icon={<RefreshCcw size={16} />} loading={review.isFetching} type="primary" onClick={() => setSubmitted(codes)}>
            生成复盘
          </Button>
        </div>
      </Card>

      {review.error ? <Alert type="error" showIcon message={(review.error as Error).message} /> : null}
      {review.data ? <ReviewContent review={review.data} /> : review.isLoading ? null : <Empty description="暂无联合复盘数据" />}
    </div>
  );
}

function ReviewContent({ review }: { review: StockReviewDto }) {
  return (
    <>
      <section className="stock-review-cards">
        {review.cards.map((card, index) => (
          <article key={card.code || index}>
            <div>
              <strong>{card.name || "-"} {card.code || ""}</strong>
              <Tag color={index === 0 ? "red" : "blue"}>{card.role || card.theme || "候选"}</Tag>
            </div>
            <p>{card.coreLogic || card.summary || "-"}</p>
            <small>{card.evidenceState || card.industry || "-"}</small>
          </article>
        ))}
      </section>

      <div className="stock-review-grid">
        <Card title="产业链卡位">
          <div className="stock-chain-native">
            {review.chain.map((item, index) => (
              <article key={`${item.title || item.name}-${index}`}>
                <span>{index + 1}</span>
                <strong>{item.title || item.name || item.stage || "-"}</strong>
                <p>{item.text || item.summary || item.stock || "-"}</p>
              </article>
            ))}
          </div>
        </Card>
        <Card title={review.focus?.title || "重点拆解"}>
          {(review.focus?.points || []).map((point) => <p className="stock-focus-line" key={point}>{point}</p>)}
        </Card>
      </div>

      <Card title="横向对比">
        <Table dataSource={review.comparison} pagination={false} rowKey={(_, index) => String(index)} columns={comparisonColumns} />
      </Card>

      <div className="stock-review-grid">
        <Card title="五问复盘">
          <div className="stock-qna-native">
            {review.qna.map((item, index) => (
              <article key={index}>
                <strong>{item.question || `问题 ${index + 1}`}</strong>
                <p>{item.answer || "-"}</p>
              </article>
            ))}
          </div>
        </Card>
        <Card title="优先级">
          <div className="stock-priority-native">
            {review.priority.map((item) => (
              <article key={item.rank || item.stock}>
                <strong>{item.rank}. {item.stock}</strong>
                <Tag>{item.action}</Tag>
                <p>{item.logic}</p>
                <small>{item.evidence}</small>
              </article>
            ))}
          </div>
        </Card>
      </div>

      <Card title="风险清单">
        <Space direction="vertical">
          {review.risks.map((risk) => <Alert key={risk} type="warning" showIcon message={risk} />)}
        </Space>
      </Card>
    </>
  );
}

const comparisonColumns = [
  { title: "股票", render: (_: unknown, row: Record<string, any>) => <strong>{row.name || row.stock || "-"} {row.code || ""}</strong> },
  { title: "主题", dataIndex: "theme" },
  { title: "产业链位置", dataIndex: "chainPosition" },
  { title: "证据", dataIndex: "evidence" },
  { title: "动作", dataIndex: "action" },
  { title: "风险", dataIndex: "risk" }
];
