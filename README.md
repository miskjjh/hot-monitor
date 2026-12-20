# Hot Monitor

一个面向 AI 领域的热点监控工具。输入监控关键词后，系统会结合 Twitter API、搜索抓取和多个补充来源，识别新热点并通过 WebSocket、浏览器推送和邮件发送通知。

## 已完成内容

1. 需求文档与技术方案文档。
2. React + Vite + Tailwind CSS Web 控制台。
3. Express + SQLite 后端。
4. 可选的 X 关键词搜索。
5. Bing 搜索抓取、Hacker News、GitHub Trending、arXiv 数据源。
6. OpenRouter AI 分析链路。
7. WebSocket 实时推送。
8. 浏览器推送接入。
9. SMTP 邮件通知接入。
10. Agent Skill 初稿。

## 文档

1. docs/01-requirements.md
2. docs/02-solution.md
3. docs/03-mcp-research-notes.md

## 本地运行

### 1. 安装依赖

在仓库根目录执行：

npm install

### 2. 配置环境变量

将 apps/server/.env.example 复制为 apps/server/.env，并填写以下关键项：

1. OPENROUTER_API_KEY
2. X_SEARCH_ORIGIN 和 X_SEARCH_KEY（可选，需同时设置）
3. SMTP_HOST
4. SMTP_PORT
5. SMTP_USER
6. SMTP_PASS
7. SMTP_FROM
8. NOTIFY_EMAIL_TO
9. VAPID_PUBLIC_KEY
10. VAPID_PRIVATE_KEY

TwitterAPI.io 已停服，旧配置 `TWITTERAPI_IO_KEY` 无法恢复检索。若使用兼容服务，
请在服务端设置可信的 HTTPS 源地址和对应的独立密钥，例如：

```dotenv
X_SEARCH_ORIGIN=https://api.blipbird.com
X_SEARCH_KEY=replace_with_matching_key
```

每个关键词每轮请求一页，按返回结果计费的服务可能收取整页费用，应用只筛选前 10 条。
在公开部署前限制监控创建和扫描入口的访问。删除这两项并重启可恢复原配置。
不配置 X 时，其他四个来源仍可使用。

### 3. 启动开发环境

在仓库根目录执行：

npm run dev

默认地址：

1. Web: http://localhost:5173
2. API: http://localhost:8787

## 测试

在仓库根目录执行：

1. npm run build
2. npm test

## 验收建议

1. 打开 Web 页面。
2. 新增一个监控词，例如 GPT-5。
3. 点击立即扫描。
4. 检查热点流是否更新。
5. 如已配置 VAPID，点击启用浏览器推送。
6. 如已配置 SMTP，确认邮件通知是否送达。
7. 如已配置 OpenRouter 和 X 搜索，检查 AI 分析与 Twitter 数据是否生效。

## 当前限制

1. 第一版重在跑通主链路，部分数据源仍是轻量抓取实现。
2. Twitter 与 OpenRouter 需要真实密钥后才能发挥完整能力。
3. 浏览器推送需要 VAPID 密钥配置后才能启用。
4. 生产化前还需要补充更细的限频、缓存和观测能力。
