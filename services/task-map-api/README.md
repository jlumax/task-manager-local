# TaskDada 任务地图 AI 接入

普通用户无需填写 API Key、启动桌面助手或登录云端账号。网页自动领取浏览器访问凭证，由独立 HTTP 后端调用兼容 Chat Completions 的模型。模型密钥只保存在后端。正式网页发布在 `https://taskdada.cn/task-manager-local/`；独立 AI 服务入口为 `https://taskdada-task-map-api.jlumax.workers.dev`。

## 本地测试

要求 Node.js 22.18+（使用内置 node:sqlite；该版本可能输出实验性提示）。在 `versions/local_v1.1_开发版` 执行 `npm run dev:map`，打开 `http://127.0.0.1:4179`，进入任务地图，点击“智能整理”或“重新分析”。首次确认数据使用说明后开始分析，后续可直接使用。右侧显示设置中可查看今日剩余次数与数据说明。

启动脚本优先使用进程中的 `TASK_MAP_API_KEY`、`TASK_MAP_BASE_URL`、`TASK_MAP_MODEL`；缺省时仅在本地复用 `apps/server/.env` 的 `DAILY_INSIGHT_*` 三项。模型须支持 JSON object 输出。真实密钥不会写入网页或源码。

单独运行：复制 `.env.example` 为 `.env`，填写模型配置后执行 `node --env-file=.env src/server.mjs`。

## 用户流程与数据范围

1. 网页自动取得 30 天有效的随机访问凭证，保存在浏览器 IndexedDB。过期或服务端拒绝时自动更新一次；模型超时、失败不会自动重发，避免重复调用。
2. 首次分析明确说明发送范围：当前所选项目与“含已完成”范围内的任务 ID、标题、项目、状态，以及最近 3 条文字进展（每条最多 600 字符）。搜索只筛选地图展示，不改变分析范围。图片、附件不发送。
3. 服务返回主题分类、内容相关/前后依赖/可能重复关系；验证真实任务 ID、原文摘录与依赖环。建议由用户确认，手动分类和排序会保留。
4. 地图结果仍存本机。后端不保存任务正文、进展、分析结果或原始 IP，保存凭证哈希、过期时间、额度计数，以及下述匿名访问统计；AI 供应商会处理发送的文字，保留政策取决于运营方选用的服务。

## 接口与额度

- `GET /health`：模型配置状态，不返回密钥。
- `POST /session`，JSON `{}`：领取访问凭证与额度，不发送任务。此接口本身按网络限量。
- `GET /usage`：`Authorization: Bearer <token>`，查看浏览器剩余次数。
- `POST /analyze`：同上认证，JSON `{tasks:[{id,title,project,status,progress:[{time,content}]}]}`。每次最多 80 项、总文字 60,000 字符；返回地图与 `usage`。

默认每浏览器每日 3 次成功分析、每网络每日 100 次模型请求、全站每日 500 次模型请求、每网络每日最多发放 30 个凭证、同时最多 2 个分析且同凭证只允许 1 个。Node 后端可由环境变量调整额度；Worker 部署沿用上述固定默认值，按北京时间 0 点更新。分析前原子预占额度；模型失败退回浏览器额度，网络/全站请求次数仍计入，每凭证最多每日额度的 3 倍尝试。并发拒绝、无效输入和未配置模型不扣额度。HTTP 401/413/429/503 等由网页显示可读提示。

这些是免登录试用额度，凭证代表浏览器，不代表实名用户或付费账号。清理浏览器会得到新凭证，但网络与全站上限仍生效。来源白名单只负责浏览器 CORS，不代替凭证和额度校验。后端不会因客户端自行修改额度而放行。

## Node 单实例托管配置（可选）

1. 后端设置 `TASK_MAP_HOST=0.0.0.0`、模型三项、至少 32 字符随机的 `TASK_MAP_IDENTITY_SECRET`；将 `TASK_MAP_ALLOWED_ORIGINS` 设为实际网站来源（协议+主机+端口，不带路径）。默认只绑定本机，回环运行未设置身份密钥时会在数据目录生成本机密钥。
2. `TASK_MAP_DATA_PATH` 指向持久磁盘（默认服务目录 `.data/access.sqlite`）。保留 SQLite 主文件与 WAL 数据，不能放在随容器销毁的临时目录。`.data` 和 `.env` 已忽略。配套 Dockerfile 用于单实例容器；挂载 `/app/.data` 并确保 node 用户可写。容器构建未在本机实测。
3. 通过 HTTPS 网关对外提供服务，建议同站点代理 `/task-map-api/*`（移除前缀转发到本服务）。静态前端默认调用该路径；独立域名需构建前设置 `NEXT_PUBLIC_TASK_MAP_API_URL=https://实际后端域名`，服务已支持 Authorization 的 CORS 预检。此公开地址不是密钥。
4. 默认只使用 socket IP，忽略伪造 X-Forwarded-For。反向代理部署时，应由网关覆盖可信 IP 头、阻止绕过网关访问后端，再设置 `TASK_MAP_CLIENT_IP_HEADER` 为该头名；未设置时同一网关的用户可能共享网络额度。
5. 当前支持单进程单副本；额度通过 SQLite 事务持久化，并发锁为进程内。扩展多副本前需共享额度与分布式锁，不能使用各副本独立数据库。全站次数上限是调用次数上限，不是人民币预算；运营方应同时设置供应商费用上限。
6. V1.0 部署版目录未修改；发布源为 V1.1 独立开发副本。

验证：`npm test`，覆盖权限、持久化、额度、失败退回、CORS、并发、伪造代理头、模型输入输出和地图状态/拖动排序。


## Cloudflare Worker 部署

正式后端使用 `wrangler.jsonc` 和一个名为 `global-v1` 的 SQLite Durable Object，集中执行浏览器/网络/全站额度与并发检查。计数与凭证哈希持久化，升级服务或空闲回收不清空额度；模型请求的任务文字和分析结果不入库。Worker 仅信任 Cloudflare 公网入口提供的 `CF-Connecting-IP`，不使用客户端 X-Forwarded-For。服务不输出任务正文或密钥日志。

在服务目录执行 `npm ci` 后运行 `npm run deploy`。首次发布需用 `npx wrangler secret bulk` 从标准输入提供 `TASK_MAP_API_KEY` 和至少 32 字符随机的 `TASK_MAP_IDENTITY_SECRET`；更新时保留原身份密钥，不在源码、构建产物或命令参数中填写。模型地址/型号和允许来源在配置中维护。不要改变 `global-v1` 对象名或删除 namespace，否则会新建额度存储。

静态网页构建时设置 `NEXT_PUBLIC_TASK_MAP_API_URL=https://taskdada-task-map-api.jlumax.workers.dev`，并保留原 GitHub Pages base path。正式发布仓库为 `jlumax/task-manager-local`，工作流 `deploy-web-local.yml`。网页继续免激活，首次欢迎页沿用线上版本。域名解析未改变；workers.dev 在不同网络下的可访问性需以实际访问为准。


## 公开访问统计

本地版页脚显示“累计访客 × 人 · 累计访问 × 次”。打开页面时发送随机浏览器标识与当前页面事件标识；同一浏览器只累计一位访客，刷新增加访问次数，切换列表/笔记/地图不增加访问次数。相同页面事件重试只计一次。清空浏览器存储、无持久存储的隐私模式或换设备会被视为新访客，因此是按浏览器估算的人数。离线或统计接口失败不影响任务功能，失败访问不补传。

Worker 新增 `POST /visit`（JSON 两个随机 UUID，最多 1KB）和公开 `GET /stats`（仅累计访客、访问次数及开始日期）。复用原有 Durable Object 持久化计数，不调用 AI，不消耗分析额度。只持久化匿名标识的 HMAC 哈希和计数，不记录任务、进展、页面内容、来源网址或原始 IP；请求事件哈希保留两天用于去重，网络限流哈希短时保留。每网络每分钟最多接收 240 个有效页面事件。`TASK_MAP_IDENTITY_SECRET` 与原对象名需要保留，更新服务不会清空累计计数。

本地开发默认不记录访问，设置 `NEXT_PUBLIC_VISIT_API_URL` 才启用本地 Worker 联调。正式构建使用现有 `NEXT_PUBLIC_TASK_MAP_API_URL`，无需新密钥或第三方统计脚本。Node 单实例入口未启用访问统计；该功能使用 Worker 入口。
