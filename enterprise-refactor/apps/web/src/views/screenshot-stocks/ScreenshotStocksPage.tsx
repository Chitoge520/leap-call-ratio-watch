import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Alert, Button, Card, Input, Space, Table, Tag, Upload } from "antd";
import type { UploadFile } from "antd";
import { Bot, Download, ImageUp, Search } from "lucide-react";
import { analyzeScreenshotStocks, askScreenshotAgent, screenshotStocksExportUrl, type ScreenshotAnalysisDto } from "../../api/client";

export function ScreenshotStocksPage() {
  const [ocrText, setOcrText] = useState("300408.SZ 三环集团\n002916.SZ 深南电路");
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [question, setQuestion] = useState("请总结当前股票池，并指出最值得继续跟踪的主线。");
  const analyze = useMutation({ mutationFn: () => analyzeScreenshotStocks({ ocrText, files: files.map((file) => file.originFileObj).filter(Boolean) as File[] }) });
  const agent = useMutation({ mutationFn: () => askScreenshotAgent(question, analyze.data || {}) });
  const stocks = useMemo(() => analyze.data?.stocks || [], [analyze.data]);
  const themes = useMemo(() => analyze.data?.themes || [], [analyze.data]);

  return (
    <div className="screenshot-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Screenshot Stocks</p>
          <h2>截图选股</h2>
          <p>从截图 OCR 或手工文本中识别股票，结合 Tushare 补齐行情、题材、产业链和趋势，并保存到股票池。</p>
        </div>
      </header>

      <Card>
        <div className="screenshot-input-grid">
          <div>
            <Input.TextArea value={ocrText} onChange={(event) => setOcrText(event.target.value)} autoSize={{ minRows: 8, maxRows: 14 }} placeholder="输入股票代码、名称，或粘贴 OCR 文本" />
          </div>
          <div className="screenshot-actions">
            <Upload
              accept="image/*"
              beforeUpload={() => false}
              fileList={files}
              listType="picture"
              maxCount={8}
              multiple
              onChange={({ fileList }) => setFiles(fileList)}
            >
              <Button icon={<ImageUp size={16} />}>选择截图</Button>
            </Upload>
            <Button icon={<Search size={16} />} loading={analyze.isPending} type="primary" onClick={() => analyze.mutate()}>
              开始分析
            </Button>
            <Button icon={<Download size={16} />} disabled={!stocks.length} href={stocks.length ? screenshotStocksExportUrl(analyze.data as ScreenshotAnalysisDto) : undefined}>
              导出 Excel
            </Button>
          </div>
        </div>
      </Card>

      {analyze.error ? <Alert showIcon type="error" message={(analyze.error as Error).message} /> : null}
      {agent.error ? <Alert showIcon type="error" message={(agent.error as Error).message} /> : null}

      {analyze.data ? (
        <section className="selection-metrics">
          <MetricCard label="交易日" value={analyze.data.summary?.tradeDate || "-"} />
          <MetricCard label="股票数" value={stocks.length} />
          <MetricCard label="题材数" value={themes.length} />
          <MetricCard label="OCR" value={analyze.data.ocr?.engine || "none"} />
        </section>
      ) : null}

      <Card title="主题分布">
        <Space wrap>
          {themes.map((theme) => (
            <Tag color="blue" key={theme.theme || theme.name}>
              {theme.theme || theme.name} {theme.count ? `x${theme.count}` : ""}
            </Tag>
          ))}
          {!themes.length ? <span className="muted">暂无主题数据</span> : null}
        </Space>
      </Card>

      <Card title="识别股票">
        <Table
          dataSource={stocks}
          loading={analyze.isPending}
          pagination={{ pageSize: 10 }}
          rowKey={(record) => record.tsCode || record.name}
          columns={[
            { title: "股票", dataIndex: "name", render: (value, record) => <strong>{value || record.tsCode}</strong> },
            { title: "代码", dataIndex: "tsCode", width: 120 },
            { title: "题材", dataIndex: "theme", render: (value) => <Tag color="blue">{value || "-"}</Tag> },
            { title: "板块", dataIndex: "sector" },
            { title: "走势", dataIndex: ["trend", "state"], width: 120 },
            { title: "炒作逻辑", dataIndex: "speculationLogic", ellipsis: true }
          ]}
        />
      </Card>

      <Card title="AI 问答">
        <Space.Compact block>
          <Input value={question} onChange={(event) => setQuestion(event.target.value)} />
          <Button icon={<Bot size={16} />} loading={agent.isPending} disabled={!analyze.data} onClick={() => agent.mutate()}>
            提问
          </Button>
        </Space.Compact>
        {agent.data ? <p className="agent-answer">{agent.data.answer || JSON.stringify(agent.data)}</p> : null}
      </Card>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <span>{label}</span>
      <strong>{value}</strong>
    </Card>
  );
}
