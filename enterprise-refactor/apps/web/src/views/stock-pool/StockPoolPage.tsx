import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Form, Input, Modal, Popconfirm, Space, Table, Tag, message } from "antd";
import { Download, Plus, RefreshCcw, Save, Search, Trash2 } from "lucide-react";
import {
  deleteStockPoolStock,
  listStockPool,
  saveStockPoolStock,
  stockPoolExportUrl,
  type StockPoolItemDto
} from "../../api/client";

export function StockPoolPage() {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<StockPoolItemDto | null>(null);
  const [form] = Form.useForm<Partial<StockPoolItemDto> & { tsCode: string }>();
  const client = useQueryClient();
  const pool = useQuery({
    queryKey: ["stock-pool", search],
    queryFn: () => listStockPool({ q: search, limit: 1000 })
  });
  const save = useMutation({
    mutationFn: saveStockPoolStock,
    onSuccess: async () => {
      message.success("已保存");
      setEditing(null);
      form.resetFields();
      await client.invalidateQueries({ queryKey: ["stock-pool"] });
    }
  });
  const remove = useMutation({
    mutationFn: deleteStockPoolStock,
    onSuccess: async () => {
      message.success("已删除");
      await client.invalidateQueries({ queryKey: ["stock-pool"] });
    }
  });
  const topThemes = pool.data?.summary.topThemes || [];
  const sourceEntries = useMemo(() => Object.entries(pool.data?.summary.sources || {}), [pool.data?.summary.sources]);

  return (
    <div className="stock-pool-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Saved A-share Pool</p>
          <h2>股票池库</h2>
          <p>承接截图选股和手工维护结果，沉淀为可检索、可编辑、可导出的 A 股研究池。</p>
        </div>
        <div className="head-actions">
          <Button icon={<Download size={16} />} href={stockPoolExportUrl(search)} target="_blank">
            导出 Excel
          </Button>
          <Button icon={<RefreshCcw size={16} />} onClick={() => pool.refetch()}>
            刷新
          </Button>
          <Button
            icon={<Plus size={16} />}
            type="primary"
            onClick={() => {
              setEditing({} as StockPoolItemDto);
              form.resetFields();
            }}
          >
            新增
          </Button>
        </div>
      </header>

      <section className="stock-pool-metrics">
        <Metric title="股票数量" value={pool.data?.summary.total} />
        <Metric title="题材数量" value={pool.data?.summary.themeCount} />
        <Metric title={`最大题材 ${topThemes[0] ? `${topThemes[0].count} 只` : ""}`} value={topThemes[0]?.theme} />
        <Metric title={`主要来源 ${sourceEntries[0] ? `${sourceEntries[0][1]} 条` : ""}`} value={sourceEntries[0]?.[0]} />
      </section>

      <Card>
        <div className="stock-pool-toolbar">
          <Input
            allowClear
            prefix={<Search size={16} />}
            placeholder="搜索代码 / 名称 / 题材 / 板块 / 标签 / 备注"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Space wrap>
            {topThemes.map((item) => (
              <Tag key={item.theme} onClick={() => setSearch(item.theme)}>
                {item.theme} {item.count}
              </Tag>
            ))}
          </Space>
        </div>
        <Table
          dataSource={pool.data?.stocks || []}
          loading={pool.isLoading}
          rowKey="tsCode"
          pagination={{ pageSize: 20, showSizeChanger: true }}
          columns={[
            {
              title: "代码",
              dataIndex: "tsCode",
              width: 130,
              render: (value, row) => (
                <div>
                  <strong>{value}</strong>
                  <p className="table-subtitle">{row.source || "manual"}</p>
                </div>
              )
            },
            { title: "名称", dataIndex: "name", width: 120 },
            { title: "题材", dataIndex: "theme", width: 150 },
            { title: "板块", dataIndex: "sector", width: 150 },
            {
              title: "标签",
              dataIndex: "tags",
              width: 220,
              render: (value: string) => (
                <Space wrap>
                  {splitTags(value).map((tag) => (
                    <Tag key={tag}>{tag}</Tag>
                  ))}
                </Space>
              )
            },
            { title: "备注", dataIndex: "note", ellipsis: true },
            { title: "更新时间", dataIndex: "updatedAt", width: 170, render: formatTime },
            {
              title: "操作",
              width: 150,
              render: (_, row) => (
                <Space>
                  <Button
                    icon={<Save size={15} />}
                    size="small"
                    onClick={() => {
                      setEditing(row);
                      form.setFieldsValue(row);
                    }}
                  />
                  <Popconfirm title={`删除 ${row.tsCode}？`} onConfirm={() => remove.mutate(row.tsCode)}>
                    <Button danger icon={<Trash2 size={15} />} loading={remove.isPending} size="small" />
                  </Popconfirm>
                </Space>
              )
            }
          ]}
        />
      </Card>

      <Modal
        destroyOnClose
        confirmLoading={save.isPending}
        open={Boolean(editing)}
        title={editing?.tsCode ? `编辑 ${editing.tsCode}` : "新增股票"}
        okText="保存"
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
      >
        <Form form={form} layout="vertical" onFinish={(values) => save.mutate({ ...editing, ...values } as StockPoolItemDto)}>
          <Form.Item label="股票代码" name="tsCode" rules={[{ required: true, message: "请输入形如 603124.SH 的 ts_code" }]}>
            <Input placeholder="603124.SH" disabled={Boolean(editing?.tsCode)} />
          </Form.Item>
          <Form.Item label="名称" name="name">
            <Input placeholder="股票名称" />
          </Form.Item>
          <Form.Item label="题材" name="theme">
            <Input placeholder="例如：半导体、机器人、AI 应用" />
          </Form.Item>
          <Form.Item label="板块" name="sector">
            <Input placeholder="申万/概念/自定义板块" />
          </Form.Item>
          <Form.Item label="标签" name="tags">
            <Input placeholder="逗号分隔，如：龙头, 放量, 机构关注" />
          </Form.Item>
          <Form.Item label="备注" name="note">
            <Input.TextArea autoSize={{ minRows: 3, maxRows: 6 }} placeholder="记录入池理由、风险和明日验证点" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

function Metric({ title, value }: { title: string; value: unknown }) {
  return (
    <article>
      <strong>{String(value || "-")}</strong>
      <span>{title}</span>
    </article>
  );
}

function splitTags(value?: string) {
  return String(value || "")
    .split(/[,，\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function formatTime(value?: string) {
  return value ? String(value).slice(0, 19).replace("T", " ") : "-";
}
