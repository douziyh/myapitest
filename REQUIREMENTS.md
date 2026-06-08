# API绘图 功能需求与技术架构文档

> 面向有 Python 基础的测试工程师，目标是基于本文档从零搭建一个AI 驱动的可视化接口测试编排平台。

---

## 一、项目定位

**一句话定位**：AI 驱动的可视化 API 测试编排平台 —— "像思考一样编排，用智能来测试"。

**解决的核心问题**：
- 传统接口测试工具（Postman / JMeter / MeterSphere / Katalon）手工劳动多、复用差、学习成本高
- 测试用例编写依赖代码或脚本，QA 工程师门槛高
- 接口采集、参数管理、断言、变量传递、定时执行散落在多个工具中，缺少一体化方案

**核心闭环**：
```
AI 采集 API → 自然语言生成测试用例 → 拖拽编排测试流程 → 一键执行 → 实时日志/报告
```

**目标用户**：测试工程师、QA 团队、DevOps，希望脱离脚本编写、用流程图管理接口测试场景的团队。	

---

## 二、功能模块需求清单

每个模块标注：① 入口路径 ② 核心能力 ③ 数据库依赖 ④ 关键交互。

### 2.1 用户认证与会话

- **入口**：`/login`、`/register`，API ： `/api/user/{login,logout,register,me}`
- **能力**：
  - 用户名密码登录，密码 PBKDF2 + salt 加密存储
  - Token 写入 cookie，由 `Session` 表管理过期时间
  - `middleware.ts` 拦截未登录请求重定向到 `/login`
  - 角色：`admin` / `user`，状态：`active` / `inactive`
- **数据表**：`Users`、`Session`
- **首次启动**：通过 `scripts/init.js` 创建默认 `zyh/zyh123`

### 2.2 仪表盘

- **入口**：`/dashboard`，API：`/api/dashboard/status`
- **能力**：
  - 接口总数、用例总数、执行次数、失败用例、成功率统计卡片
  - 最近 7 天执行趋势图（recharts 折线/柱状）
  - 最近执行记录列表

### 2.3 API 录入与导入

- **入口**：`/api-repository`
- **当前保留方式**：
  1. **手动新建 API**：在 API 库中手动填写 method、url、headers、query、body 等信息
  2. **HAR 文件导入**：上传 Chrome DevTools 导出的 HAR，解析每个 entry 后选择性导入 API 库
- **暂不做**：Playwright 浏览器录制、CDP 抓包、实时抓取页面 `/api-capture`、`/api/recording/*`
- **过滤**：根据 `PlatformSettings.allowedHeaders` 白名单清洗 Header。只有白名单中的 Header 会在 HAR 导入后保留到 API 库中，其余浏览器自动头（如 `User-Agent`、`Referer`、`Sec-Fetch-*` 等）默认丢弃。这个配置的目的，是尽量只保留业务真正需要的请求头，例如 `Authorization`、`Content-Type`、`Accept` 等，避免 API 库里出现大量无意义的浏览器噪音字段。
- **数据**：用户手动选择 HAR 条目入库到 `Api` 表，手动新建 API 也直接保存到 `Api` 表

### 2.4 API 库

- **入口**：`/api-repository`，API：`/api/api-library/*`
- **能力**：
  - **左侧树形结构管理**：platform（测试平台）→ feature（功能）→ API，平台和功能像文件夹层级一样展开，API 作为叶子节点显示在功能下
  - **两级分类**：API 必须归属某个 feature（功能），feature 归属某个平台（platform）
  - **标签独立于平台/功能**：标签为自由标签（多对多），不进入左侧树，单独管理并可与任意 API 关联
  - 完整保留：method、url、headers、query（URL 后面的参数（如 ?page=1&size=10））、body、response、schema（数据的结构定义（比如字段是什么类型））、原始 HAR entry（当初从 HAR 文件导入时的那条原始记录，留作溯源）
  - 对于通过 HAR 导入的 API，额外保留并展示：响应状态码、响应状态文本、响应时间、响应数据类型（mime type），并在 API 详情中显示，便于排查和溯源
  - 自动生成 `generatedParams`（参数填充示例值）供 AI 理解，比如接口路径是 /user/{id}，它就会自动生成 {"id": "example_id"}。这样做是为了让AI 模型能理解这个接口怎么调用，以后可能用于自动生成测试脚本或文档。
  - 去重检测：method + path + domain 指纹比对（`check-duplicates`）（用 请求方法（GET/POST） + 路径 + 域名 组合成一个唯一指纹当你准备添加一个新接口时，系统会调用 check-duplicates 接口，提示你：“这个接口已经存在了，要不要跳过？”避免你的 API 库里出现很多重复的登录接口。
  - 右侧列表支持关键字 / 请求方法 / 标签筛选、批量删除、查看详情、编辑 API
  - 左侧树内支持平台、功能的新增 / 重命名 / 删除
  - 手动新建 API，并支持在创建时新增平台、功能、标签
  - 标签支持独立的增删改查管理
  - HAR 导入入库前，可为本次选中的接口统一指定平台、功能、标签后再保存到 API 库
- **数据表**：`Api`、`Platform`、`Feature`、`Tag`、`ApiTag`


### 2.5  AI 对话与智能生成测试用例

#### 2.5.1 多轮对话存储

- **入口**：API `/api/conversations/*`
- **能力**：
  - 多轮对话持久化存储
  - 会话标题自动生成（基于首条用户消息）或用户自定义
  - 支持标记 / 存储会话
- **数据表**：`Conversation`、`ConversationMessage`

#### 2.5.2 AI 智能生成测试用例

- **入口**：`/ai-generate`，API：`/api/ai/smart-generate`
- **当前 MVP 范围**：
  - 先支持 OpenAI 兼容接口生成用例草稿
  - AI 配置入口放在 `/ai-generate` 页面的抽屉中，用户不用离开 AI 生成对话页
  - AI 生成页采用常见 AI 软件布局：左侧对话记录和新建对话，右侧较大的 AI 生成聊天区
  - 配置项先包含：模型名称、API Key、Base URL、温度、最大输出 Token
  - API Key 只允许保存和覆盖，前端不回显完整密钥，只显示是否已配置
  - 先使用普通 HTTP 返回完整 JSON，不做 SSE 流式输出
  - 前端先展示草稿预览，用户确认后再保存到用例库
  - 暂不做多 AI 提供商、Function Calling、交互式确认、SKILL 上传
- **后续增强能力**：
  - 基于 OpenAI Function Calling，支持多 AI 提供商：openai、claude、baidu、alibaba、zhipu、ollama、deepseek（通过 `lib/ai-client.ts` 抽象）
  - SSE 推送 4 种消息：`thinking`（思考过程）、`tool_call`（工具调用）、`content`（流式文本）、`summary`（最终总结）
  - 健壮性：`tryFixJSON` 修复模型返回的尾随逗号、未闭合括号等格式错误
- **原有自动化流程**（`interactive=false` 时）：
  1. 用户输入自然语言（如“测试用户登录后下单流程”）
  2. AI 调用工具 `hierarchicalSearchApis` 在仓库中按平台 / 功能层级搜索候选 API
  3. AI 调用 `getApiDetail` 获取详情、`smartSearchDeleteApi` 找清理接口
  4. AI 调用 `assembleAndCreateTestCases` 拼装节点 + 边 + 断言 + 变量提取，落库到 `TestCase`
- **新增交互式确认机制**（`interactive=true` 时）：
  - 用户在请求中传入 `interactive: true`，后端生成“草稿步骤列表”后不自动落库，而是通过 SSE 发送 `draft_steps` 消息（包含每个步骤的 API 详情、断言、变量提取等）
  - 前端展示确认面板，用户可对每个步骤执行：
    - ✅ **采纳**：保留该步骤
    - ✏️ **补充**：手动修改步骤的任意字段（method、url、headers、body、断言、变量提取）
    - ❌ **跳过**：删除该步骤
    - 🧠 **自然语言补充自动补全**：用户在文本框中输入自然语言描述（如“在登录后应调用获取用户信息的 GET /api/profile”），后端调用 AI（`/api/ai/complete-step`）返回一个完整的 step 定义，合并到确认列表中
  - 用户完成全部确认后，前端调用 `/api/ai/confirm-generate`，提交每个步骤的最终决策（`accept` / `modify` / `skip` / `add`），后端根据决策组装最终步骤列表，调用 `assembleAndCreateTestCases` 落库到 `TestCase`
  - 草稿会话管理：后端使用 Redis 或内存缓存 `sessionId` → 草稿步骤
    - 默认超时时间：30 分钟（可在代码中调整）
    - 超时后自动清理，释放内存
- **支持上传 SKILL 文件（接口文档）**：
  - 在 `/ai-generate` 页面增加文件上传控件，支持上传 `.md`、`.txt`、`.json`、`.yaml` 等格式的 SKILL 文件（内容为接口说明、参数约束、业务流程等）
  - 后端 API `/api/ai/upload-skill` 接收文件并解析文本内容，将内容追加到 AI 生成测试用例的 System Prompt 中，作为上下文参考
  - AI 在搜索和组装用例时会优先使用 SKILL 文件中的接口定义和业务规则
  - 支持多个 SKILL 文件同时上传，合并上下文
- **对话式界面交互设计**（用于 `/ai-generate` 页面）：
  - **整体布局**：左侧为对话历史面板，右侧为实时步骤确认卡片流；或采用单一对话流，将步骤确认卡片嵌入 AI 回复消息中。
  - **消息类型**：
    - 用户消息：自然语言描述、补充说明、确认指令（“采纳”“跳过”“修改”）。
    - AI 消息：支持渲染 `thinking`（思考过程）、`tool_call`（工具调用详情）、`content`（流式文本）、`draft_steps`（可交互步骤卡片）、`summary`（最终总结）。
  - **对话状态管理**：
    - 维护 `sessionId`，支持断点续聊、重新生成、手动终止生成流。
    - 每一步 `draft_steps` 卡片需包含“采纳/补充/跳过”按钮，补充时弹出模态框或行内编辑表单。
    - 自然语言补充自动补全：用户在卡片的文本区输入描述后，前端调用 `/api/ai/complete-step`（SSE 或普通 HTTP），返回完整 step 预览，用户确认后替换原步骤或作为新步骤插入。
  - **SKILL 文件上传**：对话界面顶部提供“上传接口文档（SKILL）”按钮，支持拖拽上传，上传成功后显示文件名，并在后续对话中自动生效。用户可随时清除或更换 SKILL 文件。
  - **模式切换**：界面提供“一键自动生成”开关（对应 `interactive=false`）与“对话式交互生成”（`interactive=true`）切换，默认使用对话式。
  - **最终生成**：当所有步骤确认完毕，界面提供“生成测试用例”按钮，前端收集决策数组调用 `/api/ai/confirm-generate`，成功后在对话流中展示生成的用例 ID 和链接，并提供“查看用例详情”按钮。
  - **错误处理**：AI 返回格式错误时，调用 `tryFixJSON` 重试，并在对话中提示用户手动修正。
- **数据存储**：`TestCase` 表需增加字段 `interactiveSessionId`（可选）和 `generationMode`（`auto` / `interactive`），用于追溯生成方式。同时通过 `Conversation` 和 `ConversationMessage` 表存储完整的对话历史（包括用户输入、AI 思考过程、工具调用记录、最终生成的测试用例关联等）。

### 2.6 可视化测试用例编排

- **入口**：
  - `/test-orchestration`（测试用例编排页）：拖拽编排、保存、快速打开已保存用例
  - `/test-cases`（测试用例库）：系统化管理所有测试用例，支持搜索、分页、删除、打开编排
- **API**：`/api/test-cases/*`（包括 GET 列表、POST 创建、GET/:id 详情、PUT/:id 更新、DELETE/:id 删除）
- **核心**：基于 `@xyflow/react` 12.x 的拖拽流程图编辑器
- **节点类型**：
  - `api`：调用接口节点（含请求配置、响应提取、断言），API 节点可从 API 库中选择，选择器按"平台 / 功能"分组显示
  - `parallel`：并行执行子节点
  - `wait`：固定/随机延迟
  - `assertion`：独立断言节点
  - `condition`：条件分支（按响应分流）（分支判断：假设code=0走左边，否则右边）
- **节点的变量系统**：
  - 引用上游步骤的响应数据，固定值（上游定了就定了）
  - 节点运行时随机生成测试数据需要使用的函数：`${random()}`（生成随机数）、`${timestamp()}`（生成当前时间戳）、`${uuid()}`（生成唯一标识ID）
  - 上游节点把 jsonpath 结果存为变量供下游使用
- **保存机制**：双表存储
  - 当前编排页支持直接保存当前画布为测试用例，并可通过下拉选择器快速打开已保存用例继续编排
  - 独立测试用例库页面提供完整管理能力：搜索（按名称/描述）、分页、删除、打开编排
  - 编排页切换用例前，若画布有未保存改动，会弹确认提示
  - 编排页支持 URL 参数 `?id=xxx` 自动加载指定测试用例
  - `TestCase.flowConfig`：完整 JSON（节点、连线的边、变量）
  - `TestStep` 保存为行：拓扑序拆解的步骤（用于报表和执行器读取）
- **UX**：复制粘贴、批量删除、缩放对齐、undo / redo（`useUndoRedo` hook@xyflow/react 提供的现成钩子，它会自动记录每一步操作（添加、删除、移动、连线），不用自己写历史记录逻辑。）
- **保存陷阱**：保存前必须剥离上次执行结果，否则会污染数据库

### 2.7 测试套件

- **入口**：`/test-suites`、`/test-suites/create`、`/test-suites/[id]/edit`
- **能力**：
  - 聚合多个测试用例为一个套件，配置执行顺序
  - 环境配置：使用全局 `PlatformSettings` 或独立 `environmentConfig`
  - 执行模式：`manual`（手动）/ `scheduled`（定时，cron 表达式）
  - 调度由 Python Executor 中的 APScheduler 维护
- **数据表**：`TestSuite`、`TestSuiteCase`（多对多）

### 2.8 执行引擎与监控

- **入口**：`/execution`、`/execution/suite/[executionId]`
- **三层执行记录**：
  ```
  TestSuiteExecution（套件级）
    └── TestCaseExecution（用例级）
          └── TestStepExecution（节点级）
                └── ExecutionLog（独立日志表）
  ```
- **执行流程**：
  1. Next.js `/api/test-suites/[id]/execute` 创建 `TestSuiteExecution` 记录
  2. 通过 HTTP 调用 Python Executor `/execute`，传入 executionId
  3. Executor 异步执行，结果直接写入共享 SQLite 文件
  4. Next.js `/api/executions/suite/[executionId]/stream` 用 SSE + 500ms 轮询库推送给前端
- **执行能力**：
  - 拓扑排序节点（区分常规节点和后置清理节点）
  - 变量管理：`VariableManager` + `runtime_functions`
  - 断言：`AssertionEngine`（jsonpath-ng + 状态码 + 正则）
  - 控制：停止 / 重试

### 2.9 测试报告

- **入口**：`/reports`，API：`/api/execution-logs`
- **能力**：历史执行记录列表、按时间/套件/状态筛选、查看详情、导出
- **数据**：`ExecutionLog` 单独建表（避免单条记录过大拖慢主表）


### 2.11 平台设置

- **AI 设置入口**：AI 相关平台设置先放在 `/ai-generate` 页面抽屉中，API：`/api/platform-settings`
- **API 请求设置入口**：Base URL、Token、Session、请求头白名单等跟 AI 无关的设置，后续放在 API 库页面按钮弹框中，贴近 API 维护和导入场景。
- **当前 MVP 配置项**：
  - **AI 配置**：模型名称、API Key、Base URL、温度、最大输出 Token
  - **安全规则**：API Key 只允许保存和覆盖，前端不回显完整密钥，只显示是否已配置
  - **后续 API 库设置弹框**：环境 Base URL、Token 模式、Session 模式、请求头白名单
  - **环境**：`baseUrl` 全局前缀（所有 API 请求会拼接）
  - **Token 模式**：自定义 Header（如 `Authorization: Bearer xxx`）
  - **Session 模式**：登录接口配置，自动维护 `sessionCookies` 并定时刷新
  - **AI 扩展**：多 AI 提供商、测试连接按钮、连接失败原因提示
  - **请求头白名单**：`allowedHeaders` 决定 HAR 导入后，哪些 Header 会被保留到 API 库。只有白名单中的字段会保存，其余浏览器自动头默认丢弃。适合放业务真正依赖的头，例如 `Authorization`、`Content-Type`、`Accept`、自定义 Token Header 等。

### 2.12 用户管理

- **入口**：`/users`（admin 专属）
- **能力**：用户增删改查、改密、改角色、改状态

---

## 三、技术栈选型

# 3.1前端技术栈（仅中文 · Ant Design 风格）

| 类别 | 选型 | 版本 | 用途 |
|---|---|---|---|
| 框架 | Next.js | 16.0.1 | App Router + API Routes + standalone 输出 |
| 语言 | TypeScript | 5.x | 类型安全 |
| UI 库 | Ant Design | 5.x | 企业级组件库，内置无障碍支持 |
| 样式方案 | Ant Design 主题 + CSS Modules | - | 组件自带样式，自定义部分用 CSS Modules |
| 流程图 | @xyflow/react | 12.9.2 | 拖拽编排核心 |
| 数据请求 | @tanstack/react-query | 5.62 | 服务端状态管理（自动缓存、加载状态） |
| 表单 | react-hook-form + zod | 7.54 / 3.24 | 表单状态管理 + 数据校验 |
| 主题切换 | Ant Design ConfigProvider | 5.x | 支持亮色 / 暗色主题一键切换 |
| 图表 | recharts | 2.15 | 仪表盘统计图表 |
| 图标 | @ant-design/icons | latest | 与 Ant Design 配套的图标库 |
| 国际化 | 无 | - | 仅支持中文，页面文字直接硬编码 |

## 3.1.1前端界面额外要求

1. 整个应用只使用中文，不需要任何国际化方案。
2. 整体视觉风格基于 Ant Design 5 默认主题（蓝色主色调），并支持右上角一键切换暗色模式。
3. 页面布局建议：上边栏导航 + 顶部面包屑 + 内容区，典型企业后台框架。用户管理放在右上角用户头像下拉选项中；AI 配置放在 AI 生成页抽屉；Base URL、Token、Session、请求头白名单放在 API 库页面弹框。
4. 需要包含以下核心页面：
   - 仪表盘：使用 recharts 展示柱状图、饼图，数据从模拟 API 获取（用 react-query 请求）。
   - 流程编排页：基于 @xyflow/react 实现，支持从右侧拖拽节点到画布、连线、编辑节点信息。
   - 表单示例页：使用 react-hook-form + zod 做验证，UI 控件全部使用 Ant Design 的 Input、Select、DatePicker 等。
5. 所有网络请求使用 @tanstack/react-query 管理，并在页面中处理加载、错误、空数据状态。
6. 项目采用 Next.js App Router 模式，API Routes 可直接用于模拟后端接口。
7. 样式使用 Ant Design 组件默认样式，自定义布局和间距使用 CSS Modules，不要使用 Tailwind CSS。
8. 最终输出为一个完整的 Next.js 项目文件夹结构，包含所有组件、页面和样式文件，可直接运行。
9. 不要使用任何无衬线极简风格，所有圆角、阴影必须明显，主色调为蓝色，组件全部来自 Ant Design

### 3.2 Next.js 后端

| 库 | 版本 | 用途 |
|---|---|---|
| Prisma + @prisma/client | 6.19.0 | ORM |
| openai | 6.8.1 | 兼容多家 AI 供应商 |

### 3.3 Python 执行器（端口 8001）

| 库 | 版本 | 用途 |
|---|---|---|
| FastAPI | 0.104.1 | API 框架 |
| uvicorn | 0.24 | ASGI 服务器 |
| httpx | 0.25.1 | 异步 HTTP 客户端 |
| jsonpath-ng | 1.6.0 | 响应数据提取 |
| aiosqlite + sqlalchemy | 0.19 / 2.0.23 | 直连 Prisma 的 SQLite |
| APScheduler + pytz | 3.10.4 / 2024.1 | 定时调度 |


### 3.4 数据库

- **SQLite**（开发与中小规模生产）：`prisma/dev.db`
- **15 张核心表**（按域分组）：
  - 用户域：`Users`、`Session`
  - API 仓库：`Api`、`Platform`、`Feature`、`Tag`、`ApiTag`
  - 用例编排：`TestCase`、`TestStep`、`TestSuite`、`TestSuiteCase`
  - 执行：`TestSuiteExecution`、`TestCaseExecution`、`TestStepExecution`、`ExecutionLog`
  - AI：`Conversation`、`ConversationMessage`
  - 配置：`PlatformSettings`

---

## 四、架构与数据流

### 4.1 三服务协作架构

```
┌──────────┐   HTTP    ┌──────────────┐   读写    ┌─────────────┐
│ 浏览器    │ ────────▶ │ Next.js 3000 │ ────────▶ │  SQLite     │
└──────────┘           └──────────────┘           │ prisma/dev.db│
                           │                    │             │
                           │ HTTP 触发执行       │             │
                           ▼                    │  共享文件   │
                    ┌─────────────────┐         │             │
                    │ Executor 8001   │ ───────▶│             │
                    │ (FastAPI)       │  写入   │             │
                    └─────────────────┘         └─────────────┘
                           │
                           │ httpx 调用被测系统
                           ▼
                      ┌─────────┐
                      │ 被测 API │
                      └─────────┘
    

```

**关键设计点**：
- Executor 与 Next.js **共享同一个 SQLite 文件**（`executor/main.py` 中 `DB_PATH = ../prisma/dev.db`）
- Next.js 触发执行后，Executor 异步写库
- 前端通过 SSE + 500ms 轮询库读最新状态推送给浏览器

### 4.2 流程图 → 可执行测试 的数据流

```
1. 前端 FlowCanvas 维护 nodes / edges
2. 保存 → flowConfig JSON 存 TestCase.flowConfig
        ↓ 同时拆解
        TestStep 行（拓扑序）
3. 触发执行 → Next.js /api/test-suites/[id]/execute
        ↓ 创建 TestSuiteExecution 记录
        ↓ HTTP 调用 Executor /execute
4. Executor 读 TestCase
        ↓ _build_execution_order 拓扑排序（区分清理节点）
        ↓ 逐节点执行：VariableManager 替换 {{var}}
                     runtime_functions 替换 ${func()}
                     httpx 发请求
                     AssertionEngine 断言
                     responseExtract 提取下游变量
        ↓ 写入 TestStepExecution + ExecutionLog
5. 前端 SSE 端点轮询库 → 推送给浏览器
```

### 4.3 AI 生成用例的输入输出
- **输入**：
  - 自然语言描述（必填），如“用户注册然后下单再退款”
  - `interactive` 模式标识（可选，布尔值，默认 `false`）
    - `false`：一键自动生成，直接落库
    - `true`：对话式交互生成，先产出草案经用户确认后再落库
  - SKILL 文件（可选，支持 `.md`、`.txt`、`.json`、`.yaml`），一个或多个，内容作为系统提示的补充上下文，用于约束 API 搜索与组装
  - 会话 ID（可选），用于恢复未完成的交互式生成会话
- **过程**：
  - 加载 `getSystemPrompt()` 系统提示，并与已上传 SKILL 文件的解析文本合并
  - 通过 `lib/ai-client.ts` 抽象层调用配置的 AI 提供商（openai、claude、baidu、alibaba、zhipu、ollama、deepseek）
  - 注入工具集 `AI_TOOLS = [hierarchicalSearchApis, getApiDetail, smartSearchDeleteApi, assembleAndCreateTestCases]`，AI 通过 Function Calling 自主决定调用顺序与参数
  - **自动模式（`interactive=false`）**：AI 依次搜索接口、获取详情、匹配清理接口，最终调用 `assembleAndCreateTestCases` 直接生成含节点、边、断言、变量提取、清理步骤的 `TestCase` 并落库；若模型返回的 JSON 存在格式错误，自动调用 `tryFixJSON` 修复
  - **交互式模式（`interactive=true`）**：AI 生成草案步骤列表，不自动落库，通过 SSE 推送 `draft_steps` 消息；前端展示确认面板，用户可逐步骤 ✅ 采纳、✏️ 修改（包括 method、url、headers、body、断言、变量提取）、❌ 跳过，或通过自然语言描述调用 `/api/ai/complete-step` 自动补全新步骤；全部确认后前端提交决策数组到 `/api/ai/confirm-generate`，后端根据 `accept/modify/skip/add` 决策组装最终步骤列表，调用 `assembleAndCreateTestCases` 落库；全程用 `sessionId` 管理草稿，Redis/内存缓存有效期 30 分钟，超时自动清理
- **输出**：
  - `TestCase` 记录，包含完整的步骤定义、断言、变量提取、清理步骤，并记录 `generationMode`（`auto` 或 `interactive`）；交互式模式下额外关联 `interactiveSessionId`
  - 通过 `Conversation` 和 `ConversationMessage` 表持久化存储的完整对话历史：用户输入、AI 思考过程、工具调用记录、草案确认结果、最终生成的用例关联等
- **流式响应（SSE）**：
  - 推送消息类型包括：
    - `thinking`：AI 思考过程文本
    - `tool_call`：工具调用的函数名与参数摘要
    - `content`：流式文本内容（如生成说明）
    - `draft_steps`：交互式模式下的草案步骤数据（仅在 `interactive=true` 时出现）
    - `summary`：生成完成时的最终总结（含用例 ID 等信息）
  - 交互式模式下的步骤补全（`/api/ai/complete-step`）也支持 SSE 或普通 HTTP 响应

## 五、痛点与难点

### 5.1 Prisma 版本兼容

- Prisma 7.x 移除了 `schema.prisma` 中 `datasource.url` 字段，必须用 `prisma.config.ts`
- 项目锁定 6.19.0，不要 `npm i prisma@latest`
- `npx prisma` 可能解析到全局缓存的高版本，应使用 `./node_modules/.bin/prisma`
- Next.js 16 动态路由要求 `await params`，所有 `[id]` 类型 handler 都要改

### 5.2 Turbopack 与 Python venv 冲突

- Turbopack 无法处理 venv 内的符号链接，构建时报错
- `next.config.ts` 的 `webpack.watchOptions.ignored` 必须排除 `executor/venv`、`*.log`、`prisma/dev.db`

### 5.3 Windows 跨平台问题

- `setup.sh` 是 Bash 脚本，Windows 需 Git Bash
- Python emoji 输出在 GBK 控制台报 `UnicodeEncodeError`，启动时需 `PYTHONIOENCODING=utf-8`
- venv 路径差异：Linux 是 `venv/bin/activate`，Windows 是 `venv/Scripts/activate`
- `taskkill /PID` 在 Git Bash 下被路径转换破坏，要 `cmd //c "taskkill /PID xxx /F"`

### 5.4 数据库相对路径陷阱

- `DATABASE_URL="file:./prisma/dev.db"` 是经典错误（会生成 `prisma/prisma/dev.db` 嵌套）
- 正确写法：`file:./dev.db`（Prisma 会自动以 schema 文件所在目录为基准）
- `setup.sh` 检测并修复此问题

### 5.5 SQLite 共享并发

- Executor (Python aiosqlite) 与 Next.js (Prisma) 同时写库
- 必须开启 WAL 模式：`PRAGMA journal_mode=WAL`
- 长事务、批量插入要分块；否则 `database is locked`
- 大规模生产建议改 PostgreSQL

### 5.6 流程图节点状态污染

- `@xyflow/react` 的 `node.data` 在执行时会写入 `execution` 字段
- 保存前必须 `cleanExecutionFromNodes` 剥离，否则每次执行结果会被存到数据库
- undo/redo 历史栈也要管理大小（防止内存爆炸）

### 5.7 SSE 异步执行 + 实时日志

- Next.js Edge Runtime 不支持长连接，必须用 Node Runtime
- 套件执行 SSE 改成 500ms 轮询数据库（不是真事件订阅），简单但低效
- 设置 1 小时上限自动断开，避免连接堆积
- 前端 EventSource 断线重连要避免重复消费

### 5.8 HAR 解析与噪音过滤

- HAR 文件含大量噪音：静态资源（.js/.css/.png）、跨域 OPTIONS、analytics 上报
- 需要 mime type 白名单 + URL 黑名单 + 用户手动多选
- 同一接口多次调用要去重（method + path + domain 指纹）


### 5.10 AI Prompt 工程 + 多 Provider 适配

- OpenAI / Claude / 百度 / 阿里 / 智谱 / Ollama 的 Function Calling schema 不统一
- LLM 返回 JSON 常有格式错误（尾随逗号、注释、未闭合括号），必须 `tryFixJSON`
- Token 预算管理：长对话要做摘要，避免超 context 上限
- Prompt 里要明确"先搜索 API → 再组装"的步骤约束，否则 AI 容易跳步

### 5.11 环境变量构建时嵌入

- `NEXT_PUBLIC_EXECUTOR_URL` 必须在 `npm run build` 时确定
- 部署到不同 IP 需重新构建
- Docker 镜像方案要么烘焙固定 IP，要么用反向代理统一域名

### 5.12 认证体系

- 自实现 PBKDF2 + Session 表（不是 NextAuth）
- middleware 只做了根路径重定向，业务 API 鉴权分散在每个 route handler
- **API 路由鉴权实现**：在每个需要鉴权的 API route 中调用 `lib/auth.ts` 的 `getCurrentUser()` 或 `verifySession()` 函数
  ```typescript
  import { getCurrentUser } from "@/lib/auth";

  export async function GET() {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "未授权" }, { status: 401 });
    }
    // ...
  }
  ```
- 缺少 RBAC，只能 admin / user 二分

---

## 六、推荐搭建路线图

按依赖顺序分 7 个阶段，每个阶段是独立可交付的最小闭环。

### 阶段 1：基础设施（1-2 周）

- [ ] Next.js 16 + TypeScript + CSS Modules +Ant Design
- [ ] Prisma 6.x + SQLite + 用户表
- [ ] 自实现登录/注册/Session（PBKDF2）
- [ ] middleware 鉴权 + 路由保护
- [ ] 主题切换
- [ ] 初始化脚本：建库 + 默认管理员

**验收**：能登录、能改密、能创建用户

### 阶段 2：API 仓库（1-2 周）

- [ ] `Api` + `Platform` + `Feature` + `Tag` 表
- [ ] HAR 文件上传 + 解析 + 噪音过滤
- [ ] 仓库 CRUD + 左侧平台/功能/API 树 + 标签独立管理
- [ ] API 详情查看 / 编辑、列表筛选 / 搜索 / 去重检测
- [ ] 手动添加 API 表单

**验收**：能导入 HAR、能在仓库中浏览搜索

### 阶段 3：流程图编排器 + 单用例执行（2-3 周）

- [x] 集成 `@xyflow/react`，实现基础节点拖拽与连线
- [x] 节点配置面板（请求 / 响应提取 / 断言 / 等待）
- [x] API 节点接入 API 库，选择器按平台/功能分组显示
- [x] 测试用例保存与读取（`flowConfig` / `TestStep`）
- [x] 当前编排页快速打开已保存用例（支持关键字搜索、未保存改动提醒）
- [x] 独立测试用例库页面（搜索 / 分页 / 删除 / 打开编排）
- [x] 编排页支持 URL 参数 `?id=xxx` 自动加载测试用例
- [ ] 变量系统 `{{var}}` + 运行时函数
- [ ] FastAPI Executor + httpx + jsonpath-ng + 断言引擎
- [ ] 拓扑排序执行 + 写入 `TestStepExecution`
- [ ] SQLite WAL 模式 + 跨进程读写

**验收**：能拖拽节点、保存用例、从测试用例库或编排页重新打开用例、执行单个用例并看到结果

### 阶段 4：实时日志与监控（1 周）

- [ ] `ExecutionLog` 独立表
- [ ] SSE 端点 + 500ms 轮询
- [ ] 前端 EventSource 接收 + 实时渲染节点状态
- [ ] 停止 / 重试

**验收**：执行时能看到节点逐个变色、日志滚动

### 阶段 5：AI 智能生成（2 周）

- [x] AI 生成页左右布局：左侧平台设置和对话记录，右侧 AI 生成对话区
- [x] AI 生成页内配置 OpenAI 兼容凭证（模型/API Key/Base URL/温度/Token）
- [x] 对话记录展示和新建对话
- [ ] 多 Provider 抽象（OpenAI 兼容协议）
- [ ] Function Calling 工具集（搜索 / 详情 / 组装）
- [ ] System Prompt 工程
- [ ] SSE 推送 4 种消息类型
- [ ] JSON 修复容错
- [ ] 支持上传md格式的SKILL文件，用于生成用例            

**验收**：输入"测试登录后下单"，自动生成可执行用例

### 阶段 6：API 录入与 HAR 导入（1 周）

- [ ] 手动新建 API
- [ ] HAR 文件解析与去重
- [ ] 噪音过滤（静态资源、预检请求）
- [ ] 白名单请求头配置

**验收**：能手动维护 API，能导入 HAR 解析 API

### 阶段 7：套件与调度（1 周）

- [ ] `TestSuite` + `TestSuiteCase`
- [ ] 多用例聚合执行
- [ ] APScheduler 定时执行
- [ ] 套件级执行记录与报告

**验收**：能定时跑套件，自动生成报告

---



---

## 七、最小可行替代方案（MVP）

如果时间紧张，建议先砍掉以下功能，先跑通核心闭环：

**MVP 范围**（约 4-6 周）：
- 用户登录 + 单用户模式
- 手动录入 API 和 HAR 导入
- 流程图编辑（只支持 api 和 wait 节点）
- 单用例执行 + 简单日志
- AI 生成（只支持 OpenAI）

**砍掉**：
- 多 AI Provider（先固定 OpenAI）
- Playwright/CDP 抓包（保留 HAR 导入）
- 测试套件 + 定时调度
- 多用户与权限
- 实时 SSE（先用刷新按钮）

跑通 MVP 后，再按上面的"搭建路线图"逐步补齐。

---

## 八、推荐学习资源

- **Next.js App Router**：https://nextjs.org/docs/app
- **Prisma SQLite 实践**：https://www.prisma.io/docs/orm/overview/databases/sqlite
- **React Flow（@xyflow/react）官方教程**：https://reactflow.dev/learn
- **FastAPI + httpx 异步实践**：https://fastapi.tiangolo.com/async/
- **OpenAI Function Calling**：https://platform.openai.com/docs/guides/function-calling

---

## 九、新手快速开始指南

如果你是第一次接触这类项目，建议按以下步骤：

### 第一步：理解项目结构
- 先看 `README.md` 了解整体架构
- 再看 `prisma/schema.prisma` 理解数据模型
- 最后看 `app/app-layout.tsx` 了解页面布局

### 第二步：本地运行（无 Docker）
1. 安装 Node.js 18+ 和 Python 3.9+
2. 复制 `.env.example` 为 `.env` 并配置
3. `npm install` 安装依赖
4. `cd executor && pip install -r requirements.txt`
5. `npx prisma generate && npx prisma db push`
6. `npm run db:seed` 初始化数据
7. 终端 1：`npm run dev`
8. 终端 2：`cd executor && python main.py`

### 第三步：内网部署
如在内网环境，请参考以下文件获取依赖清单：
- `package.json` - Node.js 依赖
- `executor/requirements.txt` - Python 依赖

---
