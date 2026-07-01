# Leap Watch Enterprise

这是对旧版 `leap-call-ratio-watch` 的企业级全项目重构版本。目标是把原先的单文件前端、单文件 Node 服务和脚本集合，迁移为可部署、可扩展、可测试的前后端分离系统。

## 技术栈

- 前端：React、TypeScript、Vite、Ant Design、TanStack Query
- 后端：NestJS、TypeScript、Swagger
- 核心包：共享 DTO、市场规则引擎、AI 增强引擎
- 数据库：PostgreSQL + Prisma
- 任务/缓存预留：Redis
- 部署：Docker Compose + Nginx

## 当前覆盖的旧项目功能

| 功能 | 新项目状态 | 说明 |
| --- | --- | --- |
| 精选池 | 原生实现 | 已迁移为 `market-core + ai-core + NestJS + React` |
| 期权异常榜 | 兼容桥接 | 新 API 通过 Legacy Bridge 转发旧能力 |
| 研究报告 | 兼容桥接 | 后续迁移期权异动研究页 |
| A股复盘 | 兼容桥接 | 旧 Tushare 脚本先复用，后续拆成 NestJS service |
| 研报选股 | 兼容桥接 | 后续迁移 PDF 导入、候选抽取和 AI 选股 |
| 主线内参 | 兼容桥接 | 后续迁移 Datayes/研究库聚合和 AI 内参 |
| 联合复盘 | 兼容桥接 | 后续迁移多股对比和产业链拆解 |
| 截图选股 | 兼容桥接 | 后续迁移 OCR/文本解析和股票分析 |
| 股票池库 | 兼容桥接 | Prisma 已预留 `StockPoolItem` |
| ATR止盈止损 | 兼容桥接 | Prisma 已预留 `AtrPlanRun` |
| 信息雷达 | 兼容桥接 | Prisma 已预留 `InfoSource`、`InfoItem` |
| Datayes研报 | 兼容桥接 | 后续迁移热报采集与 PDF 接收 |
| 历史/回测 | 兼容桥接 | 后续迁移历史扫描和回测查询 |
| 系统运维 | 兼容桥接 | 后续迁移任务状态、OpenD、DeepSeek、DB 状态 |

兼容桥接的意义：所有旧 `/api/...` 能通过新 NestJS 服务转发到旧服务，保证重构期间功能不丢失。之后每个模块按优先级逐步替换为原生实现，替换完成后关闭对应桥接。

## 项目结构

```text
apps/
  web/                 React 前端工作台
  api/                 NestJS 后端服务
packages/
  shared/              共享类型、功能目录、API契约
  market-core/         精选池规则评分、主题归因、动态数据转换
  ai-core/             大模型结构化增强，严格限制只做解释层
prisma/
  schema.prisma        全功能域数据库模型
docker/
  nginx/               生产反向代理配置
docker-compose.yml     本地/单机部署编排
```

## API

原生接口：

- `GET /api/health`
- `GET /api/workspace/features`
- `GET /api/featured-pool/latest`
- `POST /api/featured-pool/run`

兼容接口：

- 除原生接口外，其他 `/api/...` 会由 `LegacyBridgeModule` 转发到 `LEGACY_API_BASE`，默认 `http://localhost:4173`。

## 精选池设计

事实数据来自 Tushare/A股复盘：

- 指数行情
- 成交额
- 涨停/跌停
- 市场宽度
- 主题热度
- 领涨股
- 策略候选和技术评分

规则引擎负责：

- 清洗无效主题，例如 `nan`
- 生成市场统计卡
- 生成动态主线
- 生成板块分组
- 生成个股评分、风险和次日验证

大模型只负责：

- 主线命名更自然
- 入选逻辑表达
- 风险提示表达
- 次日验证表达

大模型不能修改：

- 股票池名单
- 排名
- 指数
- 涨跌幅
- 成交额
- 涨停数
- Tushare事实字段

## 本地开发

```bash
cd enterprise-refactor
cp .env.example .env
npm install
npm run dev -w apps/api
npm run dev -w apps/web
```

访问：

- 前端：http://localhost:5174
- 后端：http://localhost:4174/api/health
- Swagger：http://localhost:4174/docs

如果要使用兼容桥接，需要先启动旧项目：

```bash
cd ..
npm start
```

## 构建

```bash
npm run check
npm run build
```

当前已验证通过：

- TypeScript check
- NestJS build
- Vite production build
- `GET /api/featured-pool/latest`

## 上云部署

```bash
cp .env.example .env
docker compose up -d --build
```

生产建议：

- 配置 PostgreSQL 强密码
- 使用 HTTPS
- 给后端加 JWT/API Key 鉴权
- 将 Tushare 采集从旧 Python 脚本迁移为 NestJS worker
- 将 legacy bridge 逐模块关闭
- 对 AI 输出做 JSON schema 校验和审计入库

## 后续迁移顺序

1. A股复盘：Tushare 采集、指数结构、主题热度、策略候选原生化。
2. 信息雷达：采集源、翻译、评分和搜索迁移到 Prisma。
3. 研报选股：PDF 导入、实体抽取、候选评分、AI 证据链。
4. 主线内参/Datayes：热报采集、内参历史和 AI 生成。
5. 截图选股/股票池：OCR、Tushare 补全、股票池编辑。
6. ATR/回测/历史：策略工具和历史查询服务化。
7. 期权异常榜：Futu/OpenD 扫描和 AI 期权异动分析服务化。
