# 本子柜 · BENZI SHELF

本子柜是一个 React + TypeScript 的图片与文件收纳网站：两个分区、封面、Tag、搜索、管理员后台、公开投稿箱。

当前 `supabase-pages` 分支是 **云端版**：前端是纯静态 Vite SPA，数据、登录和文件都走 **Supabase**，可托管在 Cloudflare Pages 等静态平台。之前的 Express + 本地磁盘版本在 Git 历史中（提交 `7a82afe`）。

## 云端架构

| 部分 | 实现 |
| --- | --- |
| 前端 | React 19 + Vite 8 + Tailwind CSS v4，构建产物在 `dist/` |
| 本子 / Tag / 投稿 | Supabase Postgres，表为 `public.books`、`public.tag_library`、`public.submissions` |
| 封面与附件 | Supabase Storage：`library`（公开读）与 `submissions`（私有，管理员用短时签名链接访问） |
| 管理员登录 | Supabase Auth 邮箱 + 密码；管理员名单在 `public.admins` |
| 权限 | 所有表与存储桶启用 RLS；访客只读本子并提交投稿，写本子/读投稿仅管理员 |

> `VITE_SUPABASE_PUBLISHABLE_KEY` 是可以公开的前端 publishable key；**`service_role` / `sb_secret_...` 绝不能写进前端、GitHub 或 Cloudflare Pages 环境变量。**

## Supabase 初始化

1. 在 Supabase SQL Editor 执行 [`supabase/schema.sql`](supabase/schema.sql)。它会创建表、RLS 策略、`library` / `submissions` 存储桶，并写入默认 Tag 库记录。
2. 在 Supabase 控制台 **Authentication → Users → Add user** 创建一个管理员邮箱/密码（建议自动确认邮箱）。
3. 在 SQL Editor 把该用户加入管理员名单：

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = '你的管理员邮箱'
   on conflict (user_id) do nothing;
   ```

4. 复制 `.env.supabase.example` 为 `.env.supabase.local`，填入项目 URL、publishable key 和管理员登录邮箱。该文件已被 `.gitignore` 忽略。

## 本地开发 / 构建

需要 Node `>=20.19.0` 和 pnpm。

```powershell
pnpm install
pnpm dev              # vite --mode supabase，本地前端连接云端 Supabase
pnpm build:cloud      # tsc --noEmit && vite build --mode supabase → dist/
pnpm preview:cloud    # 预览已构建的静态站点
```

只做一次性构建也可以用环境变量：`VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`、`VITE_ADMIN_EMAIL`。

## 发布到 Cloudflare Pages

在 Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**，选择本仓库并填写：

| 配置项 | 值 |
| --- | --- |
| Production branch | `supabase-pages`（合并后可设 `main`） |
| Framework preset | None / Vite（手动填写下面的命令即可） |
| Root directory | 留空（仓库根目录 `/`） |
| Build command | `pnpm build:cloud` |
| Build output directory | `dist` |
| 环境变量 `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| 环境变量 `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase 的 publishable key（不是 secret key） |
| 环境变量 `VITE_ADMIN_EMAIL` | 管理员登录邮箱 |
| 可选 `NODE_VERSION` / `PNPM_VERSION` | `22` / `11.28.5` |

`public/_redirects` 会随构建进入 `dist/`，把所有路径回退到 `index.html`，因此直接打开 `/admin` 也可以。发布后得到的免费地址是 `https://<项目名>.pages.dev`；不需要域名，也不需要 Cloudflare Tunnel。

## 重要限制：Supabase Free

- 单文件上传上限 **50MB**；用 `pnpm build:cloud` 的云端版前端也会在超过时提示并拒绝。
- Storage 共 **1GB**，数据库 **500MB**；Free 项目一周无活动会被暂停，可在 Dashboard 手动恢复。
- 从本地迁移时，真实封面和元数据可以上传；**超过 50MB 的 ZIP 未上传到云端**，仅保留在本机原数据目录。大文件需升级 Supabase Pro，或拆分/改用其他对象存储。
- 公开投稿箱允许匿名投递文本、链接和最多 20 个文件；正式公开前请评估滥用、版权与内容风险。

## 测试与结构

- `src/api.ts`：云端数据层（Supabase Auth / Postgres / Storage）。
- `src/supabase.ts`：浏览器 Supabase 客户端，仅使用 public key。
- `supabase/schema.sql`：可重复执行的表结构、RLS 策略与存储桶初始化。
- `server/`、`scripts/smoke-test.mjs`：旧本地 Express 版本保留参考，云端构建不会打包它们。

## 许可

MIT，见 [`LICENSE`](LICENSE)。
