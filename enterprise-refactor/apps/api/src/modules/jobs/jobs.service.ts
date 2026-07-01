import { Injectable, NotFoundException } from "@nestjs/common";

export type JobStatus = "queued" | "running" | "success" | "failed";

export interface JobSnapshot<T = unknown> {
  id: string;
  type: string;
  status: JobStatus;
  progress: number;
  stage: string;
  logs: string[];
  result?: T;
  error?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
}

export interface JobProgressPatch {
  progress?: number;
  stage?: string;
  log?: string;
}

@Injectable()
export class JobsService {
  private readonly jobs = new Map<string, JobSnapshot>();

  create<T>(type: string, runner: (update: (patch: JobProgressPatch) => void) => Promise<T>) {
    const now = new Date().toISOString();
    const job: JobSnapshot<T> = {
      id: crypto.randomUUID(),
      type,
      status: "queued",
      progress: 0,
      stage: "任务已创建",
      logs: ["任务已创建"],
      startedAt: now,
      updatedAt: now
    };
    this.jobs.set(job.id, job);

    void this.run(job.id, runner);
    return job;
  }

  get(id: string) {
    const job = this.jobs.get(id);
    if (!job) throw new NotFoundException(`Job not found: ${id}`);
    return job;
  }

  private async run<T>(id: string, runner: (update: (patch: JobProgressPatch) => void) => Promise<T>) {
    this.update(id, { progress: 1, stage: "任务开始执行", log: "任务开始执行" }, "running");
    try {
      const result = await runner((patch) => this.update(id, patch));
      const job = this.get(id) as JobSnapshot<T>;
      job.status = "success";
      job.progress = 100;
      job.stage = "完成";
      job.result = result;
      job.finishedAt = new Date().toISOString();
      job.updatedAt = job.finishedAt;
      job.logs = [...job.logs, "任务完成"].slice(-80);
    } catch (error) {
      const job = this.get(id);
      job.status = "failed";
      job.error = (error as Error).message;
      job.stage = "失败";
      job.finishedAt = new Date().toISOString();
      job.updatedAt = job.finishedAt;
      job.logs = [...job.logs, `失败：${job.error}`].slice(-80);
    }
  }

  private update(id: string, patch: JobProgressPatch, status?: JobStatus) {
    const job = this.get(id);
    if (status) job.status = status;
    if (typeof patch.progress === "number") {
      job.progress = Math.max(0, Math.min(99, Math.round(patch.progress)));
    }
    if (patch.stage) job.stage = patch.stage;
    if (patch.log) job.logs = [...job.logs, patch.log].slice(-80);
    job.updatedAt = new Date().toISOString();
  }
}
