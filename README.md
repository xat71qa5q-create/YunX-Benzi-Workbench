# 本子柜 · BENZI SHELF

一个本地运行、界面清爽的「本子」图片与文件收纳网站：把还没做的放进 **未做本子**，做完的挪到 **已做本子**。支持真实上传图片和任意附件、封面单独存放、彩色 Tag、管理员后台鉴权，以及所有人都能投递链接、图片和文件的 **投稿箱**。

![本子柜首页（界面预览，示例内容为生成的演示数据）](docs/preview/home.png)

## 功能

### 两个分区与本子管理

- **未做本子**（暖橘色，01）与 **已做本子**（青绿色，02）；本子可一键来回移动
- 新建/上传本子：标题、备注、选择分区；可一次多选或拖拽多张图片与多个任意文件
- 封面与附件分开：封面只显示在左侧封面位，不混入「图片与文件」、不计入附件数；封面下方可用 **上传封面图片 / 更换封面图片** 上传新图
- 附件图片缩略图（新标签页看原图）、文件下载、移除附件；移除/删除会同步清理磁盘文件
- 详情弹窗可编辑标题、备注、分区，支持「添加图片 / 文件」、删除本子（二次确认）
- 无封面时生成原创渐变字卡 `CoverPlaceholder`
- 顶部实时搜索：标题、备注、Tag、文件名；空状态、搜索无结果、加载失败、Toast 提示齐全
- 响应式：桌面左右两栏，手机上下堆叠两列卡片

### Tag 标签

- 每个本子可打多个彩色 Tag，保存后显示在卡片上（最多前 4 个，其余 `+N`）
- 详情里的 Tag 选择器：点选 / 取消、搜索过滤、输入新值后回车或「添加」新建、已选 N 折叠/展开
- **127 个内置标签**：按需求参考图里出现的文字去重整理
- 自定义 Tag 会加入持久标签库，即使暂时没有被任何本子使用也会保留
- 右键任意 Tag（已选芯片或网格中的标签）→ 确认 → 从标签库和所有本子中移除；删除记录持久保存；重新输入同名 Tag 即可恢复

### 管理员后台与权限

- **前台 `/` 图书区只读**：访客可浏览、搜索、看详情、看封面/图片、下载附件；不显示新建、上传、移动、编辑、删除按钮，也没有文件输入框
- **后台 `/admin`**：需要管理员密码登录。登录后进入带深色「管理员后台」顶栏的控制台，可新建/编辑/移动/删除本子、上传附件与封面、管理 Tag、查看投稿箱
- 密码使用 Node `crypto.scrypt` + 随机盐保存哈希（`data/admin.json`），不保存明文
- 登录成功发随机的 `HttpOnly; SameSite=Lax` session Cookie（7 天有效，服务重启需要重新登录）
- **后端强制鉴权**：除登录与公开投稿外，所有 `POST` / `PATCH` / `DELETE` 都要求管理员 Cookie，否则 `401`。图书上传的鉴权在 Multer 之前，未授权 multipart 不会写磁盘
- 登录状态失效时前端自动回到 `/admin` 登录页

### 投稿箱（所有人可用）

- 前台右上角 **投稿箱** 按钮对所有人开放，**无需登录**
- 可投递（任意组合，至少一样）：
  - **标题、给管理员的留言**（可选，最多 120 / 2000 字）
  - **链接**：每行一个，最多 10 个；不带协议的会自动补 `https://`；只接受 http / https
  - **图片**：点击或拖拽上传，本地缩略图预览
  - **文件**：TXT / ZIP / PDF / Word 等任意文件，最多 20 个，单个最大 500MB；可与图片一起上传
- 投稿单独存到 `data/db.json` 的 `submissions`，附件真实写入 `data/uploads/`；原文件名保留中文
- 访客看不到投稿列表；投稿附件不走公开文件路由，只能由管理员登录后查看/下载
- 管理员后台顶部 **投稿箱** 按钮显示待处理数（有新的时为橙色高亮）。点开是管理员收件箱：
  - 最新在前，查看状态（待处理 / 已处理）、标题、时间、留言、可点击链接、图片缩略图与文件
  - 查看投稿图片 / 下载投稿文件；标记已处理 / 重新标为待处理；刷新
  - 删除投稿（二次确认）会同时删除它的全部磁盘附件

## 界面预览

> **内容提示**：默认 Tag 词典（`src/tags.ts`）及下面的 Tag 选择器截图含成人向文字标签，仅作为文字分类；仓库不含成人图片或用户上传的作品。如果作为 Public 仓库发布，请确认可以接受这些文字可见；否则建议使用中性词库或改为 Private 仓库后再发布。

| | |
|---|---|
| ![投稿箱](docs/preview/submission.png) | ![管理员投稿箱](docs/preview/admin-inbox.png) |
| 前台公开投稿箱：链接、图片、文件都能投 | 管理员投稿箱：查看、下载、标记、删除 |
| ![管理员登录](docs/preview/admin-login.png) | ![Tag 选择器](docs/preview/tags.png) |
| 管理员登录页 `/admin` | Tag 选择器（截图含默认词库中的文字） |
| ![本子详情](docs/preview/detail.png) | ![上传封面](docs/preview/cover-upload.png) |
| 本子详情：左右布局，封面与附件分开 | 没有封面时的「上传封面图片」 |
| ![手机端](docs/preview/mobile.png) | ![空书架](docs/preview/empty.png) |
| 手机宽度布局 | 初始空书架 |

所有截图使用为演示生成的虚构标题、封面临时素材和小文件；**不是任何真实用户的收藏或上传内容**。

## 快速开始

环境：Node.js 20.19+ 或 22.12+（开发时使用 Node 24、pnpm 11），需要可运行 Vite 8 的系统。

```powershell
# PowerShell（项目根目录）
pnpm install

# 推荐：第一次启动前设置管理员密码
$env:BENZI_ADMIN_PASSWORD = '换成你自己的强密码'
pnpm dev
```

```bash
# macOS / Linux
pnpm install
BENZI_ADMIN_PASSWORD='choose-a-strong-password' pnpm dev
```

- 访客前台：<http://127.0.0.1:5180/>
- 管理员后台：<http://127.0.0.1:5180/admin>
- 如果在首次启动（还没有 `data/admin.json`）时没有设置 `BENZI_ADMIN_PASSWORD`，服务会随机生成一个初始密码并在终端打印一次；请保存好它
- 修改密码：设置新的 `BENZI_ADMIN_PASSWORD` 后重启服务，会用新密码重新生成 `data/admin.json` 的哈希；重置时也可以删除 `data/admin.json` 后用环境变量重启
- 当前开发进程如果已经初始化过 `data/admin.json`，以文件里设置的密码为准；环境变量会在启动时轮换该文件中的哈希

生产模式（不需要 dev server）：

```powershell
pnpm build     # tsc --noEmit + vite build → dist/
pnpm start     # Express 提供 API 并托管 dist/
```

也可以使用 `npm run dev` 等 npm 脚本。不能直接双击 `index.html`：页面依赖 `/api` 和上传后端。

## 环境变量与数据

| 变量 | 默认 | 作用 |
|---|---|---|
| `PORT` | `5180` | 监听端口 |
| `HOST` | `127.0.0.1` | 默认仅本机；设为 `0.0.0.0` 会暴露到局域网，请先阅读安全说明 |
| `BENZI_DATA_DIR` | `./data` | 数据目录（包括上传文件、数据库与密码哈希） |
| `BENZI_ADMIN_PASSWORD` | 首次随机生成 | 设置/轮换管理员密码 |

运行时生成的文件（**全部被 `.gitignore` 忽略，不在 Git 仓库里**）：

| 路径 | 内容 |
|---|---|
| `data/db.json` | JSON 数据库：`books`（本子、独立 `cover`、`files`、`tags`）、`tagLibrary`（自定义/已删除 Tag）、`submissions`（投稿、状态、附件元数据） |
| `data/uploads/` | 上传的原始图片与文件（本子附件、封面、投稿附件）；UUID 随机文件名 + 原扩展名，原中文名保存在元数据 |
| `data/admin.json` | 管理员密码的随机盐 + `scrypt` 哈希（不保存明文，权限依赖本机文件系统） |

- 写入 `db.json` 使用临时文件 + rename；读取失败时从空结构开始（**请自行备份 `data/`**）
- 删除附件 / 本子 / 投稿时，对应磁盘文件也删除
- 旧版本把封面混在 `files` 里，读取时会自动迁移到独立的 `cover` 字段
- 首次启动自动创建 `data/`、`data/uploads/`、`data/db.json`、`data/admin.json`

## 上传规则与安全说明

- 单个文件最大 **500MB**；普通本子上传每次最多 **50 个文件**；投稿每次最多 **20 个文件 + 10 个链接**
- 图片可内联预览的扩展名：`.jpg .jpeg .png .webp .gif .avif .bmp`；PDF 内联打开；其他（包括 SVG / HTML / JS）按附件下载，带 `X-Content-Type-Options: nosniff` 与 `Content-Disposition: attachment`
- 文件名保留中文（修正 multipart 的 latin1 编码）；上传路径使用随机 UUID，不采用用户文件名作磁盘路径
- 公开只读接口：健康检查、`GET /api/books`、`GET /api/tags`、`GET /api/files/:fileId`（只查本子附件/封面，不查投稿附件）与登录状态检查
- 公开写接口只有 `POST /api/submissions`（投稿箱）。新建本子、编辑、上传附件/封面、移动、删除 Tag、标记/删除投稿、下载投稿附件都要管理员 session
- **这是本地单用户/小范围使用的项目，不是 hardened 公网服务**：没有 HTTPS、验证码、限流、防病毒扫描、存储配额、审计日志、账号体系或 CSRF token；管理员 Cookie 在没有 HTTPS 时不带 `Secure`
- 想开放到公网前，至少需要：HTTPS 反向代理、修改强管理员密码、反向代理层限流/访问控制、对公开投稿上传做配额与恶意文件防护、备份与恢复方案
- 不承诺适合作任何特定用途；默认标签词典含成人向文字，请自行确认所在地区/平台规则

## 技术栈与结构

- **前端**：React 19 + TypeScript 7 + Vite 8 + Tailwind CSS v4（主题变量 + 自定义组件样式）+ lucide-react + `@fontsource-variable/noto-sans-sc` / `noto-serif-sc`
- **后端**：Node.js ESM + Express 5 + Multer 2（磁盘存储）+ Node `crypto.scrypt` / `randomBytes`
- 开发模式由 Express 挂载 Vite middleware，API、HMR、页面同源同端口

```text
.
├─ server/
│  └─ index.mjs              # Express API、管理员鉴权、公开投稿、上传/下载、持久化
├─ src/
│  ├─ main.tsx               # 路径分发：/admin → AdminGate，其余 → 只读前台 App
│  ├─ App.tsx                # 前台/管理员书架、搜索、弹窗、投稿箱状态
│  ├─ AdminGate.tsx           # /admin 登录门、退出登录
│  ├─ api.ts                 # fetch API 封装、错误与 401 事件
│  ├─ tags.ts                # 127 个默认 Tag 与色板
│  ├─ types.ts               # Book / StoredFile / TagLibrary / Submission 等类型
│  ├─ format.ts / useModalBehavior.ts / index.css / vite-env.d.ts
│  └─ components/
│     ├─ BrandMark.tsx  ZoneSection.tsx  BookCard.tsx  CoverPlaceholder.tsx
│     ├─ CreateBookModal.tsx  SubmissionModal.tsx  AdminInboxModal.tsx
│     ├─ BookDetailModal.tsx  TagPicker.tsx  FileGlyph.tsx  ui.tsx
├─ scripts/
│  ├─ smoke-test.mjs          # 自带隔离服务器的 Playwright 端到端测试
│  └─ fixtures/               # 原创示例测试素材（小 PNG/TXT/MD/ZIP）
├─ docs/preview/              # README 界面截图（虚构示例数据）
├─ public/favicon.svg
├─ index.html  vite.config.ts  tsconfig.json
├─ package.json  pnpm-lock.yaml  pnpm-workspace.yaml
├─ LICENSE
└─ README.md
```

运行时、依赖和构建产物 `node_modules/`、`dist/`、`data/` 不入库。

## API 速查

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| `GET` | `/api/health` | 公开 | 健康检查 |
| `GET` | `/api/books` | 公开 | 全部本子 + `tagLibrary` |
| `GET` | `/api/tags` | 公开 | 标签库状态 `{ custom, deleted }` |
| `GET` | `/api/files/:fileId` | 公开 | 本子封面/附件：图片与 PDF 内联，其余附件下载 |
| `POST` | `/api/submissions` | **公开** | `multipart/form-data`：`title` `message` `links`（JSON 数组字符串）`files[]`；至少一项内容 |
| `GET` | `/api/auth/status` | 公开 | 当前是否管理员登录 |
| `POST` | `/api/auth/login` | 公开 | JSON `{ password }`；成功设置 HttpOnly session |
| `POST` | `/api/auth/logout` | 公开 | 清除 session 与 Cookie |
| `GET` | `/api/submissions` | 管理员 | 投稿列表（最新在前） |
| `GET` | `/api/submissions/:submissionId/files/:fileId` | 管理员 | 查看/下载投稿附件 |
| `PATCH` | `/api/submissions/:id` | 管理员 | `{ status: "new" \| "handled" }` |
| `DELETE` | `/api/submissions/:id` | 管理员 | 删除投稿与它的磁盘附件 |
| `POST` | `/api/books` | 管理员 | 新建：`title` `note` `status` `coverIndex` `files[]`，可选 `tags`（JSON 字符串） |
| `PATCH` | `/api/books/:id` | 管理员 | 改 `title` / `note` / `status` / `tags` / `coverId` |
| `DELETE` | `/api/books/:id` | 管理员 | 删除本子、封面与全部附件 |
| `POST` | `/api/books/:id/files` | 管理员 | 追加附件 `files[]`（不会自动成为封面） |
| `DELETE` | `/api/books/:id/files/:fileId` | 管理员 | 移除单个附件与磁盘文件 |
| `POST` | `/api/books/:id/cover` | 管理员 | 上传新封面（字段 `cover`）；不写入 `files`，旧封面文件被替换删除 |
| `DELETE` | `/api/tags/:tag` | 管理员 | 从标签库和所有本子删除 Tag；记入 `deleted` |

## 测试

```powershell
pnpm build
pnpm test:smoke
```

`scripts/smoke-test.mjs` 会自己启动**隔离的测试服务器**（随机端口 + 临时 `BENZI_DATA_DIR` + 随机管理员密码）并用 Playwright 驱动真实 Chrome；不会读写工作目录的 `data/`。需要本机安装 Chrome / Edge，或通过 `CHROME_PATH` 指定；若没有 `dist/` 会自动走 dev 模式，也可 `SMOKE_DEV=1 pnpm test:smoke`。覆盖 23 组检查：访客只读与 401、公开投稿、管理员登录与投稿箱、上传/下载/图片内联、封面与附件分离、Tag 选择/自定义/右键删除、持久化、删除清理等；当前全部通过、0 条 console/page error。

## 内容、隐私与许可

- 仓库不包含任何真实用户数据：`data/` 被忽略；示例截图里的标题、封面、文件和投稿均为虚构演示素材
- 本项目的默认 Tag 词典来自需求参考图，含成人向文字标签。它们只是字符串元数据；如对此敏感，请调整 `src/tags.ts` 与相关截图后再公开
- 本项目代码以 [MIT License](LICENSE) 发布；版权归 Benzi Shelf contributors 所有
- 第三方依赖保持各自许可证：React / React DOM / Express / Multer / Vite / Tailwind CSS 等为 MIT，lucide-react 为 ISC，Playwright 与 TypeScript 为 Apache-2.0，Noto Sans SC / Noto Serif SC 为 SIL OFL-1.1（通过 Fontsource 打包）。安装依赖时请一并遵守其许可证与字体命名/署名要求
