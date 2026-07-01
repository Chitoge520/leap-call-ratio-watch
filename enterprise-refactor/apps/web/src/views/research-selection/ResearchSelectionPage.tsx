import { useMemo } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Alert, Button, Card, Space, Table, Tag, Upload, message } from "antd";
import type { UploadFile } from "antd";
import { Brain, FileUp, FolderInput, RefreshCw } from "lucide-react";
import {
  getLatestResearchSelection,
  importResearchReports,
  listResearchReports,
  runResearchSelection,
  uploadResearchReports,
  type ResearchSelectionDto
} from "../../api/client";

export function ResearchSelectionPage() {
  const latest = useQuery({ queryKey: ["research-selection-latest"], queryFn: getLatestResearchSelection, retry: false });
  const reports = useQuery({ queryKey: ["research-reports"], queryFn: () => listResearchReports(80) });
  const importDir = useMutation({
    mutationFn: () => importResearchReports(),
    onSuccess: () => {
      message.success("研报目录导入完成");
      reports.refetch();
    }
  });
  const run = useMutation({
    mutationFn: (requireAi: boolean) => runResearchSelection(requireAi),
    onSuccess: () => latest.refetch()
  });
  const upload = useMutation({
    mutationFn: (files: UploadFile[]) => uploadResearchReports(files.map((file) => file.originFileObj).filter(Boolean) as File[]),
    onSuccess: () => {
      message.success("PDF 上传导入完成");
      reports.refetch();
    }
  });

  const selection = (run.data || latest.data) as ResearchSelectionDto | undefined;
  const candidates = useMemo(() => selection?.candidates || [], [selection]);

  return (
    <div className="research-selection-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Research Selection</p>
          <h2>研报选股</h2>
          <p>把卖方研报入库后，抽取 A 股候选、主题证据、产业链位置、价格逻辑、壁垒逻辑和技术确认。</p>
        </div>
        <Space wrap>
          <Upload
            accept=".pdf,application/pdf"
            beforeUpload={() => false}
            maxCount={12}
            multiple
            showUploadList={false}
            onChange={({ fileList }) => {
              if (fileList.length) upload.mutate(fileList);
            }}
          >
            <Button icon={<FileUp size={16} />} loading={upload.isPending}>
              上传 PDF
            </Button>
          </Upload>
          <Button icon={<FolderInput size={16} />} loading={importDir.isPending} onClick={() => importDir.mutate()}>
            导入目录
          </Button>
          <Button icon={<RefreshCw size={16} />} loading={run.isPending} onClick={() => run.mutate(false)}>
            规则分析
          </Button>
          <Button icon={<Brain size={16} />} loading={run.isPending} type="primary" onClick={() => run.mutate(true)}>
            AI 增强分析
          </Button>
        </Space>
      </header>

      {latest.error && !selection ? <Alert showIcon type="info" message={(latest.error as Error).message} /> : null}
      {run.error ? <Alert showIcon type="error" message={(run.error as Error).message} /> : null}
      {importDir.error ? <Alert showIcon type="error" message={(importDir.error as Error).message} /> : null}
      {upload.error ? <Alert showIcon type="error" message={(upload.error as Error).message} /> : null}

      <section className="selection-metrics">
        <MetricCard label="研报数" value={selection?.summary?.reportCount ?? reports.data?.reports?.length ?? "-"} />
        <MetricCard label="候选数" value={selection?.summary?.candidateCount ?? candidates.length} />
        <MetricCard label="AI 状态" value={selection?.aiStatus?.status || "未运行"} />
        <MetricCard label="生成时间" value={selection?.generatedAt ? new Date(selection.generatedAt).toLocaleString() : "-"} />
      </section>

      <Card title="候选股票">
        <Table
          dataSource={candidates}
          loading={latest.isLoading || run.isPending}
          pagination={{ pageSize: 10 }}
          rowKey={(record) => `${record.tsCode || record.name}-${record.theme}`}
          columns={[
            { title: "股票", dataIndex: "name", render: (value, record) => <strong>{value || record.tsCode}</strong> },
            { title: "代码", dataIndex: "tsCode", width: 120 },
            { title: "主题", dataIndex: "theme", render: (value) => <Tag color="blue">{value || "-"}</Tag> },
            { title: "产业链位置", dataIndex: "chainSegment" },
            { title: "分数", dataIndex: "totalScore", width: 90, sorter: (a, b) => Number(a.totalScore || 0) - Number(b.totalScore || 0) },
            { title: "核心逻辑", dataIndex: "explanation", ellipsis: true }
          ]}
        />
      </Card>

      <Card title="已入库研报">
        <Table
          dataSource={reports.data?.reports || []}
          loading={reports.isLoading || importDir.isPending || upload.isPending}
          pagination={{ pageSize: 8 }}
          rowKey="id"
          columns={[
            { title: "标题", dataIndex: "title", ellipsis: true },
            { title: "券商", dataIndex: "broker", width: 120 },
            { title: "日期", dataIndex: "reportDate", width: 120 },
            { title: "状态", dataIndex: "status", width: 110, render: (value) => <Tag color={value === "parsed" ? "green" : "gold"}>{value}</Tag> },
            { title: "文本量", dataIndex: "textChars", width: 100 }
          ]}
        />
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
