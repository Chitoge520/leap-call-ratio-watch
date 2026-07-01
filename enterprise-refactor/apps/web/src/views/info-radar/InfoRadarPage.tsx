import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Drawer, Input, Select, Space, Table, Tag } from "antd";
import { Languages, RadioTower, RefreshCcw } from "lucide-react";
import {
  collectInfoRadar,
  getInfoRadarItem,
  getInfoRadarMetrics,
  listInfoRadarItems,
  translateInfoRadar,
  type InfoRadarItemDto
} from "../../api/client";

export function InfoRadarPage() {
  const [search, setSearch] = useState("");
  const [tier, setTier] = useState("");
  const [selectedId, setSelectedId] = useState<string | number | null>(null);
  const client = useQueryClient();
  const metrics = useQuery({ queryKey: ["info-radar", "metrics"], queryFn: getInfoRadarMetrics });
  const items = useQuery({
    queryKey: ["info-radar", "items", search, tier],
    queryFn: () => listInfoRadarItems({ search, tier, pageSize: 25 })
  });
  const detail = useQuery({
    queryKey: ["info-radar", "detail", selectedId],
    queryFn: () => getInfoRadarItem(selectedId!),
    enabled: selectedId !== null
  });
  const collect = useMutation({
    mutationFn: () => collectInfoRadar(12),
    onSuccess: () => refresh(client)
  });
  const translate = useMutation({
    mutationFn: () => translateInfoRadar(40),
    onSuccess: () => refresh(client)
  });

  return (
    <div className="info-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Global Info Radar</p>
          <h2>信息雷达</h2>
          <p>全球科技信息源采集、翻译、评分、检索与详情追踪。</p>
        </div>
        <div className="head-actions">
          <Button icon={<RadioTower size={16} />} loading={collect.isPending} type="primary" onClick={() => collect.mutate()}>
            采集
          </Button>
          <Button icon={<Languages size={16} />} loading={translate.isPending} onClick={() => translate.mutate()}>
            翻译
          </Button>
        </div>
      </header>

      <section className="radar-metrics">
        <Metric title="总资讯" value={metrics.data?.total} />
        <Metric title="今日新增" value={metrics.data?.today} />
        <Metric title="高信号" value={metrics.data?.highSignal} />
        <Metric title="已翻译" value={metrics.data?.translated} />
        <Metric title="待翻译" value={metrics.data?.pendingTranslation} />
        <Metric title="健康源" value={`${metrics.data?.healthySources || 0}/${metrics.data?.totalSources || 0}`} />
      </section>

      <Card>
        <div className="radar-toolbar">
          <Input.Search allowClear placeholder="搜索标题/摘要/主题/来源" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Select
            allowClear
            placeholder="来源等级"
            value={tier || undefined}
            options={["A", "B", "C", "D"].map((item) => ({ value: item, label: item }))}
            onChange={(value) => setTier(value || "")}
          />
          <Button icon={<RefreshCcw size={16} />} onClick={() => refresh(client)}>
            刷新
          </Button>
        </div>
        <Table
          dataSource={items.data?.items || []}
          loading={items.isLoading}
          pagination={{ total: items.data?.total || 0, pageSize: items.data?.pageSize || 25 }}
          rowKey={(row) => String(row.id)}
          onRow={(row) => ({ onClick: () => setSelectedId(row.id) })}
          columns={[
            {
              title: "标题",
              dataIndex: "title",
              render: (_, row: InfoRadarItemDto) => (
                <div>
                  <strong>{row.titleZh || row.title}</strong>
                  <p className="table-subtitle">{row.summaryZh || row.summary}</p>
                </div>
              )
            },
            { title: "来源", dataIndex: "sourceName", width: 180 },
            { title: "等级", dataIndex: "tier", width: 80, render: (value) => <Tag>{value}</Tag> },
            { title: "评分", dataIndex: "totalScore", width: 90, render: (value) => Number(value || 0).toFixed(0) },
            { title: "时间", dataIndex: "publishedAt", width: 170, render: (value, row) => formatTime(value || row.collectedAt) }
          ]}
        />
      </Card>

      <Drawer width={680} title="资讯详情" open={selectedId !== null} onClose={() => setSelectedId(null)}>
        {detail.data ? <InfoDetail item={detail.data} /> : null}
      </Drawer>
    </div>
  );
}

function Metric({ title, value }: { title: string; value: unknown }) {
  return (
    <article>
      <strong>{String(value ?? "-")}</strong>
      <span>{title}</span>
    </article>
  );
}

function InfoDetail({ item }: { item: InfoRadarItemDto }) {
  return (
    <div className="radar-detail">
      <Space wrap>
        <Tag>{item.sourceName}</Tag>
        <Tag>{item.tier}</Tag>
        <Tag>{item.translationStatus}</Tag>
        <Tag>{Number(item.totalScore || 0).toFixed(0)}</Tag>
      </Space>
      <h3>{item.titleZh || item.title}</h3>
      <p>{item.summaryZh || item.summary}</p>
      <a href={item.url} rel="noreferrer" target="_blank">
        打开原文
      </a>
    </div>
  );
}

function refresh(client: ReturnType<typeof useQueryClient>) {
  void client.invalidateQueries({ queryKey: ["info-radar"] });
}

function formatTime(value?: string) {
  return value ? String(value).slice(0, 19).replace("T", " ") : "-";
}
