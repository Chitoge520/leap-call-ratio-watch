import { Modal, Progress, Timeline } from "antd";
import type { JobDto } from "../api/client";

export function TushareProgressModal({
  open,
  job,
  title = "正在获取 Tushare 数据"
}: {
  open: boolean;
  job?: JobDto;
  title?: string;
}) {
  const percent = job?.status === "success" ? 100 : job?.progress || 0;
  const status = job?.status === "failed" ? "exception" : job?.status === "success" ? "success" : "active";
  const logs = (job?.logs || []).slice(-8).reverse();

  return (
    <Modal closable={false} footer={null} maskClosable={false} open={open} title={title} width={600}>
      <div className="tushare-progress">
        <Progress percent={percent} status={status} />
        <p>{job?.stage || "任务已提交，等待后端开始执行。"}</p>
        {job?.error ? <p className="red-text">{job.error}</p> : null}
        <Timeline
          items={logs.map((log, index) => ({
            color: index === 0 && job?.status === "running" ? "blue" : "gray",
            children: log
          }))}
        />
        <small>{job ? `任务 ${job.id} · 状态 ${job.status} · 更新时间 ${formatTime(job.updatedAt)}` : "正在创建任务..."}</small>
      </div>
    </Modal>
  );
}

function formatTime(value?: string) {
  return value ? String(value).slice(0, 19).replace("T", " ") : "-";
}
