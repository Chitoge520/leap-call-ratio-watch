import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Progress, Table, Tag } from "antd";
import { RefreshCcw } from "lucide-react";
import { getOpsStatus } from "../../api/client";

export function OpsPage() {
  const status = useQuery({ queryKey: ["ops-status"], queryFn: getOpsStatus, refetchInterval: 30000 });
  const data = status.data;

  return (
    <div className="ops-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Operations</p>
          <h2>系统运维</h2>
          <p>查看服务健康、数据库、旧服务桥接、环境配置和模块迁移状态。</p>
        </div>
        <Button icon={<RefreshCcw size={16} />} loading={status.isFetching} onClick={() => status.refetch()}>
          刷新
        </Button>
      </header>

      {status.error ? <Alert type="error" showIcon message={(status.error as Error).message} /> : null}
      {data ? (
        <>
          <section className="ops-metrics">
            <Metric label="原生模块" value={`${data.features.native}/${data.features.total}`} />
            <Metric label="桥接模块" value={String(data.features.bridge)} />
            <Metric label="数据库" value={data.database.connected ? "正常" : "异常"} tone={data.database.connected ? "green" : "red"} />
            <Metric label="旧服务" value={data.legacy.connected ? "在线" : "离线"} tone={data.legacy.connected ? "green" : "red"} />
            <Metric label="DeepSeek" value={data.ai?.deepSeekBalance?.available ? "可用" : "异常"} tone={data.ai?.deepSeekBalance?.available ? "green" : "red"} />
          </section>

          <div className="ops-grid">
            <Card title="服务状态">
              <Descriptions column={1} bordered size="small">
                <Descriptions.Item label="服务">{data.service.name}</Descriptions.Item>
                <Descriptions.Item label="状态"><Tag color="green">{data.service.status}</Tag></Descriptions.Item>
                <Descriptions.Item label="环境">{data.service.nodeEnv}</Descriptions.Item>
                <Descriptions.Item label="时间">{data.service.timestamp}</Descriptions.Item>
              </Descriptions>
            </Card>
            <Card title="配置状态">
              <Descriptions column={1} bordered size="small">
                <Descriptions.Item label="Tushare">{yesNo(data.config.tushareConfigured)}</Descriptions.Item>
                <Descriptions.Item label="OpenAI/DeepSeek">{yesNo(data.config.openAiConfigured)}</Descriptions.Item>
                <Descriptions.Item label="MySQL">{yesNo(data.config.mysqlConfigured)}</Descriptions.Item>
                <Descriptions.Item label="旧服务">{data.config.legacyApiBase}</Descriptions.Item>
              </Descriptions>
            </Card>
            <Card title="DeepSeek 余额">
              <Descriptions column={1} bordered size="small">
                <Descriptions.Item label="监控">{yesNo(data.ai?.deepSeekBalance?.enabled)}</Descriptions.Item>
                <Descriptions.Item label="API">{yesNo(data.ai?.deepSeekBalance?.configured)}</Descriptions.Item>
                <Descriptions.Item label="可用状态">
                  <Tag color={data.ai?.deepSeekBalance?.available ? "green" : "red"}>{data.ai?.deepSeekBalance?.available ? "可用" : "不可用"}</Tag>
                </Descriptions.Item>
                <Descriptions.Item label="最近检查">{data.ai?.deepSeekBalance?.lastCheckedAt || "-"}</Descriptions.Item>
                <Descriptions.Item label="余额">
                  {formatBalances(data.ai?.deepSeekBalance?.balanceInfos)}
                </Descriptions.Item>
                {data.ai?.deepSeekBalance?.error ? <Descriptions.Item label="错误">{data.ai.deepSeekBalance.error}</Descriptions.Item> : null}
              </Descriptions>
            </Card>
          </div>

          <Card title="迁移进度">
            <Progress percent={Math.round((data.features.native / Math.max(data.features.total, 1)) * 100)} />
            <Table dataSource={data.features.items} pagination={false} rowKey="key" columns={featureColumns} />
          </Card>
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: "green" | "red" }) {
  return (
    <article className={tone || ""}>
      <strong>{value}</strong>
      <span>{label}</span>
    </article>
  );
}

function yesNo(value: unknown) {
  return <Tag color={value ? "green" : "red"}>{value ? "已配置" : "未配置"}</Tag>;
}

function formatBalances(rows?: Array<{ currency?: string; totalBalance?: string; grantedBalance?: string; toppedUpBalance?: string }>) {
  if (!rows?.length) return "-";
  return rows.map((row) => `${row.currency || "CNY"} 总额 ${row.totalBalance || "0"}，赠金 ${row.grantedBalance || "0"}，充值 ${row.toppedUpBalance || "0"}`).join("；");
}

const featureColumns = [
  { title: "模块", dataIndex: "title" },
  { title: "API", dataIndex: "apiPrefix" },
  {
    title: "状态",
    dataIndex: "status",
    render: (value: string) => <Tag color={value === "native" ? "green" : value === "legacy-bridge" ? "gold" : "default"}>{value}</Tag>
  },
  { title: "说明", dataIndex: "description" }
];
