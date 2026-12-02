# 社团管理系统：项目说明与协作约定

给后续接手开发的智能体或开发者的工作说明。本项目已完成后端、网页前端（学生端＋老师管理后台）、AI 层的开发与联调，微信小程序正在迁移中。

## 项目组成

| 目录 | 内容 |
| --- | --- |
| 仓库根目录 | 微信小程序（原生）：`app.json`、`pages/`、`utils/api.js` |
| `server/` | 后端：Node.js 26 + 内置 `node:sqlite` + Express 5，单文件数据库 |
| `web/` | 网页前端：React 19 + Vite，构建产物输出到 `server/public`，由后端直接提供页面 |
| `docs/` | 需求文档、设计方案、流程图 |

## 本地运行与访问地址

- 正式服务：http://localhost:8787 （数据库 `server/data/club.db`，管理员学号 `2216460076`）
- 演示服务：http://localhost:8788 （数据库 `server/data-demo`，账号见下表）
- 同一局域网内的手机访问：http://10.52.64.96:8787 （电脑防火墙需放行 Node）

启动命令（在仓库根目录执行）：

```bash
# 正式服务
cd server
npm install          # 首次
npm start            # http://localhost:8787

# 演示服务（演示数据单独一份，不碰正式库）
node --env-file-if-exists=.env test/tmp/seedDemo.js
DATA_DIR=data-demo UPLOADS_DIR=data-demo/uploads BACKUPS_DIR=data-demo/backups PORT=8788 node --env-file-if-exists=.env src/server.js

# 网页前端开发模式（带热更新，接口代理到 8787）
cd web
npm install          # 首次
npm run dev          # http://localhost:5173
npm run build        # 正式构建，产物进 server/public
```

演示账号（密码已统一为初始密码）：超级管理员 `90000001 / 123456`，社团管理员 `20260002 / 123456`，普通学生 `20260001 / 123456`、`20260003 / 123456`、`20260004 / 123456`。

## 后端约定（已完成，不要重写）

- 认证：学号＋密码登录。网页用 httpOnly Cookie 会话；小程序用登录接口返回的 `token`，放在 `Authorization: Bearer <token>` 头。首次登录必须改密，改密前除改密接口外一律拒绝（错误码 `MUST_CHANGE_PASSWORD`）。
- 统一返回格式：成功 `{"ok":true,"data":...}`；失败 `{"ok":false,"code":"...","message":"..."}`。常用错误码：`UNAUTHORIZED`、`MUST_CHANGE_PASSWORD`、`FORBIDDEN`、`VALIDATION_FAILED`、`NOT_FOUND`、`ALREADY_SIGNED_UP`、`ACTIVITY_FULL`、`DEADLINE_PASSED`、`LEAVE_EXISTS`、`CHECKIN_NOT_ELIGIBLE`、`ALREADY_CHECKED`、`TOKEN_EXPIRED`、`WECHAT_NOT_CONFIGURED`、`AI_UNAVAILABLE`。
- 时间全部用毫秒时间戳；列表分页参数 `page`、`pageSize`（上限 100）。
- 接口地图（完整清单见 [docs/网站后端与AI层设计.md](docs/网站后端与AI层设计.md) 第 6 节）：

| 功能 | 接口 |
| --- | --- |
| 登录/会话 | `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`POST /api/auth/change-password` |
| 资料 | `PUT /api/profile` |
| 社团 | `GET /api/clubs`、`GET /api/clubs/:id`、`POST /api/clubs/:id/join`、`GET /api/clubs/:id/requests`、`POST /api/clubs/:id/requests/:rid/review`、`GET /api/clubs/:id/members` |
| 活动 | `GET /api/activities`、`GET /api/activities/:id`、`POST /api/activities`、`PATCH /api/activities/:id`、`DELETE /api/activities/:id` |
| 报名/请假 | `POST /api/activities/:id/signup`、`POST /api/activities/:id/leave`、`GET /api/activities/:id/registrations`、`POST /api/activities/:id/registrations/:rid/review`、`POST /api/activities/:id/registrations/review-batch`、`GET /api/activities/:id/export`、`GET /api/my/registrations` |
| 提醒 | `POST /api/activities/:id/subscribe` |
| 签到 | `GET /api/activities/:id/checkin-code`（返回二维码图片 dataURL 与过期时间）、`GET /api/activities/:id/checkin/status`、`POST /api/activities/:id/checkin/verify` |
| 回顾 | `GET /api/archives`、`GET /api/archives/:activityId`、`PUT /api/archives/:activityId`、`GET /api/files/:id` |
| 我的 | `GET /api/my/memberships`、`GET /api/my/join-requests` |
| 管理后台 | `/api/admin/*`（监控、告警、备份、AI 线路与提示词、待确认操作、接口令牌），仅超级管理员或接口令牌可用 |

- 业务红线（不要破坏）：活动由第一主办社团管理员管理；人数上限发布后锁定；报名截止后内容锁定；请假通过保留名额但失去签到资格；候补按提交时间自动递补；签到码 90 秒有效且带服务端签名，重复签到被拦截；删除活动须先给订阅用户发取消通知，发送失败则保留活动。

## 网页前端（已完成，供小程序参照实现）

- 学生端页面：登录、强制改密、活动列表（按社团筛选）、活动详情（报名/请假/提醒/签到入口）、我的报名、社团目录/详情、我的社团、个人资料、签到码（自动刷新）、扫码签到（摄像头＋备用输入）、回顾列表/详情。
- 管理后台：监控面板（网站运行/AI 服务/业务概况/备份告警）、告警中心、社团与成员、活动编辑、报名请假审核、签到员指定、回顾上传、新生导入、账号重置、AI 控制台（对话＋待确认操作＋立即巡检）、AI 服务线路、提示词版本与灰度、备份、接口令牌。
- 值得照抄的实现：[web/src/api.js](web/src/api.js)（请求封装与错误处理）、[web/src/pages/Activities.jsx](web/src/pages/Activities.jsx)（列表与分页）、[web/src/pages/ActivityDetail.jsx](web/src/pages/ActivityDetail.jsx)（报名/请假/订阅状态机）、[web/src/pages/CheckinCode.jsx](web/src/pages/CheckinCode.jsx)、[web/src/pages/CheckinScan.jsx](web/src/pages/CheckinScan.jsx)。
- 视觉基线：背景 `#f4f7f4`、主色 `#3f7355`、卡片圆角白底；学生端登录后进入活动页，底部导航为 活动 / 社团 / 回顾 / 我的。

## 微信小程序（学生端＋常用管理已完成）

- 已完成 20 个页面：学生端 13 页（登录、改密、活动详情、社团目录与详情、我的社团、我的报名、个人资料、签到码、扫码签到、回顾列表与详情、活动首页）＋「我的」入口页＋常用管理 6 页（管理首页、活动发布编辑、报名请假审核、活动人员设置、回顾上传、入社申请审核）。底部导航使用原生 tabBar：活动 / 社团 / 回顾 / 我的。
- 公共层：`utils/api.js`（请求、上传、登录态）、`utils/config.js`（数据环境）、`utils/util.js`（时间格式、状态文案、受控文件下载）。页面统一读 `app.wxss` 的样式类。
- 数据环境：正式 `http://127.0.0.1:8787`、演示 `http://127.0.0.1:8788`，可在登录页或「我的」页切换；令牌按环境分别存储，互不串号。「我的」页还可填自定义后端地址供真机调试。
- 记住登录：首次登录保存令牌（后端有效期 30 天），再次打开直接进首页；收到 `UNAUTHORIZED` 清会话跳登录，收到 `MUST_CHANGE_PASSWORD` 跳改密页。
- 签到：扫码只调摄像头，另有手动输入签到码备用入口；签到码图片由后端 `checkin-code` 返回，前端把 base64 写成本地临时图片展示，不接触原始令牌。
- 订阅消息：`GET /api/miniapp/config` 返回微信配置与模板编号；未配置时活动详情给出大白话提示，不阻断其他操作。
- 回顾照片和导出名单通过带令牌的 `arraybuffer` 请求下载到本地临时文件，再用于预览或打开，不把令牌写进图片地址。
- 小程序约定：
  - 开发者工具里已关闭合法域名校验（`project.config.json` 的 `urlCheck: false`）；真机调试须在同一局域网，并用「我的」页的自定义后端地址或改成 `http://10.52.64.96:8787`。
  - OpenID 绑定与订阅消息需要真实 AppID：在 `server/.env` 填写 `WX_APPID`、`WX_SECRET`、`SUBSCRIBE_TEMPLATE_ID` 后重启后端；未配置时登录退回学号密码，相关接口返回 `WECHAT_NOT_CONFIGURED`。
  - `project.config.json` 已把 `server/`、`web/`、`docs/` 排除出小程序打包。
- 待办：真机验证摄像头扫码、订阅消息弹窗与照片选择；正式 AppID 配置后再用于体验版。

## AI 层（已上线，改动前先读设计文档）

- 两个 AI 工作节点：运维巡检员（每天 8 点自动巡检，报告进告警中心）、管理辅助（管理后台对话）。提示词在数据库里版本化管理，可在后台热切换和灰度发布；全文见 [docs/网站后端与AI层设计.md](docs/网站后端与AI层设计.md) 第 8 节。
- AI 服务走 TeamoRouter 中转的 DeepSeek：主服务 `deepseek-v4-flash`，备用 `deepseek-v4-pro`；连续失败 3 次暂停 10 分钟并自动换线。密钥加密存库（AES-256-GCM，主密码在 `server/.env` 的 `MASTER_KEY`）。
- 硬性规则：AI 只能建议，任何改数据的操作都生成“待确认操作”，管理员点确认后由后端校验并执行；AI 提示词里不放任何密钥。
- 告警与巡检文案面向学校老师，必须使用大白话，不出现字段名、路径、状态码等术语；技术原文只写日志。

## 测试与常见操作

```bash
cd server && npm test        # 35 项集成测试，改后端后必须全量通过
npm run make-admin -- 学号    # 把已有账号提升为超级管理员
npm run make-admin -- 学号 姓名 班级 密码   # 创建新的超级管理员
```

## 代码规范

以下按目录约定，新代码照现有文件写，不要另起风格。

### 通用

- 标识符用 camelCase，常量用大写下划线（如 `HOST_LIMIT`）；数据库列用 snake_case，序列化给前端后转 camelCase。
- 所有时间都是**毫秒时间戳**（`Date.now()`）。前端展示时才格式化，后端不返回字符串日期。
- 面向用户的错误、提示和 AI 文案用大白话：说清"发生了什么、怎么办"，不出现字段名、接口路径、状态码、堆栈。技术原文只写日志。
- 不要臆造或补全缺失信息。信息不够时如实指出，请用户补充。

### 后端（`server/`）

- ESM 写法（`import` / `export`），不用 CommonJS。
- 分层固定：`routes/` 只解析 query/body、调 service、`res.json({ ok:true, data })`；业务校验、权限判断、数据库操作全放 `services/`。路由里不写业务规则。
- 错误统一 `throw Errors.validation(...)` / `forbidden` / `notFound` / `conflict(code, msg)`，由 `app.js` 的中间件包装成统一失败响应；不要在路由里手写 `res.status(...).json({ok:false})`。需要新错误码时在 `src/errors.js` 加工厂方法并同步设计文档第 6 节。
- 权限校验用现成的 `assertCanManageActivity`、`isClubAdmin`、`isSuperAdmin` 等，不要在各处重复写判断。签到员只查"是否在本活动的 `checkin_staff_ids` 里"，不要拿社团管理员身份代替。
- 涉及多张表的写操作用 `withTransaction(db, () => {...})`；单条简单写入可直接执行。
- 入口参数必须校验：时间用 `toMillis(value, label)`，人数、字符串长度等显式判断范围后再用。列表接口统一支持 `page`、`pageSize`（上限 100）和 `keyword`（模糊搜索，限 100 字符）。
- SQL 一律用 `?` 占位符传参，不拼接用户输入。
- 任何改数据的操作都要写审计（`writeAudit`），尤其是 AI 待确认操作、角色变更、删除。

### 网页前端（`web/`）

- 所有请求走 `web/src/api.js`，不要在各页面裸写 `fetch`。登录过期由 `api.js` 统一派发 `auth:expired`，页面不要各自处理 401。
- 页面放 `web/src/pages/`，列表与分页照 `Activities.jsx` 写；状态机（报名/请假/订阅）照 `ActivityDetail.jsx` 写。
- 视觉基线：背景 `#f4f7f4`、主色 `#3f7355`、卡片圆角白底。改动前先比对现有页面，不要引入第二套配色。

### 微信小程序（仓库根目录）

- 小程序用 CommonJS `require`，与后端相反。**路径层级是最容易错的地方**：`pages/xxx/yyy.js` 用 `../../utils/api.js`，`pages/admin/activity/edit.js` 这类三层目录必须用 `../../../utils/api.js`。写错编译不会报错，只在运行时报 `module ... is not defined`，所以改完要单独校验 require 目标是否存在。
- 公共逻辑放 `utils/`（请求、环境、格式化、受控文件下载），页面只做数据绑定和事件转发，不要在页面里重复实现请求或格式化。
- 新增页面要同时建 `.js/.json/.wxml/.wxss` 四个文件，并在 `app.json` 的 `pages` 注册；WXML 里每个 `bindtap`/`bindinput`/`bindchange` 的方法都必须在 `Page({})` 中存在。
- 日期选择器不要用 `new Date("YYYY-MM-DDTHH:mm:ss")`：iOS 会当 UTC 解析，比北京时间差 8 小时。用 `utils/util.js` 的 `toPicker`/`fromPicker`（数值构造本地时间）。
- 令牌按环境隔离存储（`sessionToken:formal` / `sessionToken:demo`），不要改成单一 key；自定义后端地址只覆盖 URL，不改变环境归属。
- 受保护的图片和导出文件用带令牌的 `arraybuffer` 请求下载到本地临时文件再预览/打开，不要把令牌拼进图片 URL。
- 样式优先用 `app.wxss` 的通用类（`.card`、`.btn-primary`、`.search-bar` 等），页面 wxss 只写本站特有样式。

### 改完必做的检查

1. `cd server && npm test` —— 35 项集成测试必须全过。
2. 小程序校验：所有页面 JS 语法、WXML 事件绑定、`require()` 目标文件是否真实存在（编译不查路径，必须单独查）。
3. 开发者工具编译：`cli.bat preview --project "仓库根目录"`，确认 `√ preview`。
4. 改了接口或数据结构，同步更新 `docs/网站后端与AI层设计.md` 第 6 节。

## 约束与注意事项

- 密码 scrypt 加盐哈希，数据库不存明文；不要输出或记录任何密码、密钥、令牌。
- 不要修改 `server/.env` 里的 `MASTER_KEY`：改动后数据库里已加密的 AI 密钥将无法解密。
- 本机 Node 安装在 `C:\Users\wrh\tools\node`；命令行找不到 `node` 时把该目录加进 PATH。
- 不使用 M3E Canvas（已弃用）；`docs/m3e-design.json` 只是历史文件，不作为设计依据。
- 修改接口或数据结构时同步更新 `docs/网站后端与AI层设计.md`。

## 文档索引

- [docs/项目需求文档.md](docs/项目需求文档.md)：业务需求、角色权限、验收标准、页面清单
- [docs/网站后端与AI层设计.md](docs/网站后端与AI层设计.md)：系统结构、数据表、接口清单、AI 设计与提示词全文
- [docs/user-flow.mmd](docs/user-flow.mmd)、[docs/user-experience-flow.mmd](docs/user-experience-flow.mmd)：业务流程图与用户视角体验图
- [docs/演示服务启动检查清单.md](docs/演示服务启动检查清单.md)：8788 演示服务启动、健康检查、账号验证与故障对照
