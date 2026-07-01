import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Alert, Button, Card, Input, InputNumber, Space, Tag } from "antd";
import { Download, Play } from "lucide-react";
import { getDatayesCollectorScript, runDatayesHotReports } from "../../api/client";

export function DatayesPage() {
  const [keywords, setKeywords] = useState("PCB MLCC 六氟化钨 CPO 液冷");
  const [limit, setLimit] = useState(8);
  const run = useMutation({ mutationFn: () => runDatayesHotReports({ keywords, limit, windowDays: 7 }) });
  const script = useMutation({ mutationFn: () => getDatayesCollectorScript({ keywords, limit }) });

  return (
    <div className="datayes-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Datayes Research</p>
          <h2>Datayes 研报</h2>
          <p>抓取萝卜投研热报、接收 PDF、入库并联动主线内参。当前原生入口复用旧抓取和入库 adapter。</p>
        </div>
      </header>

      <Card>
        <div className="datayes-toolbar">
          <Input value={keywords} onChange={(event) => setKeywords(event.target.value)} placeholder="PCB MLCC 六氟化钨 CPO 液冷" />
          <InputNumber min={1} max={30} value={limit} onChange={(value) => setLimit(Number(value || 8))} />
          <Button icon={<Play size={16} />} loading={run.isPending} type="primary" onClick={() => run.mutate()}>
            自动抓取并入库
          </Button>
          <Button icon={<Download size={16} />} loading={script.isPending} onClick={() => script.mutate()}>
            生成采集脚本
          </Button>
        </div>
      </Card>

      {run.error ? <Alert type="error" showIcon message={(run.error as Error).message} /> : null}
      {script.error ? <Alert type="error" showIcon message={(script.error as Error).message} /> : null}

      {run.data ? (
        <Card title="抓取结果">
          <Space wrap>
            <Tag color="green">{run.data.status || "done"}</Tag>
            <Tag>下载 {run.data.crawler?.saved?.length || 0}</Tag>
            <Tag>入库 {run.data.imported?.imported || 0}</Tag>
          </Space>
          <p className="datayes-result">{run.data.message || run.data.brief?.coreSummary || "-"}</p>
        </Card>
      ) : null}

      {script.data?.script ? (
        <Card title="浏览器采集脚本">
          <p>复制到已登录 Datayes 的浏览器控制台运行，用于页面内批量下载 PDF 并回传 API。</p>
          <Input.TextArea value={script.data.script} autoSize={{ minRows: 12, maxRows: 24 }} readOnly />
        </Card>
      ) : null}
    </div>
  );
}
