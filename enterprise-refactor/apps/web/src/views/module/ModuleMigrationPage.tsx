import { Alert, Button, Card, Descriptions, Tag } from "antd";
import { ExternalLink } from "lucide-react";
import type { WorkspaceFeature } from "@leap-watch/shared";

export function ModuleMigrationPage({ feature }: { feature: WorkspaceFeature }) {
  return (
    <div className="module-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Enterprise Module</p>
          <h2>{feature.title}</h2>
          <p>{feature.description}</p>
        </div>
        <Tag color={feature.status === "native" ? "green" : "gold"}>{statusText(feature.status)}</Tag>
      </header>

      <Alert
        showIcon
        type="info"
        message="该功能已纳入新项目重构边界"
        description="当前阶段通过 NestJS 兼容网关转发到旧项目能力，保证功能不丢失；后续会按模块逐步替换为原生 NestJS service + React 页面。"
      />

      <Card>
        <Descriptions bordered column={1} size="middle">
          <Descriptions.Item label="模块 Key">{feature.key}</Descriptions.Item>
          <Descriptions.Item label="新前端路由">{feature.route}</Descriptions.Item>
          <Descriptions.Item label="API 前缀">{feature.apiPrefix}</Descriptions.Item>
          <Descriptions.Item label="迁移状态">{statusText(feature.status)}</Descriptions.Item>
        </Descriptions>
      </Card>

      <Card title="迁移策略">
        <ol className="migration-list">
          <li>保留旧接口兼容入口，避免重构期间功能中断。</li>
          <li>把脚本、数据库访问、AI调用拆成 NestJS service。</li>
          <li>把旧 DOM 拼接页面拆成 React 组件和 TanStack Query 数据流。</li>
          <li>写入 Prisma 模型，保留每次运行的原始输入、规则输出和AI输出。</li>
          <li>完成模块验收后关闭对应 legacy bridge。</li>
        </ol>
      </Card>

      <Button icon={<ExternalLink size={16} />} href={feature.apiPrefix} target="_blank">
        打开兼容 API
      </Button>
    </div>
  );
}

function statusText(status: WorkspaceFeature["status"]) {
  if (status === "native") return "原生实现";
  if (status === "legacy-bridge") return "兼容桥接";
  return "计划中";
}
