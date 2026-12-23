# 本子柜 · BENZI SHELF

本子柜是一个 React + TypeScript 的图片与文件收纳网站：两个分区、封面、Tag、搜索、管理员后台、公开投稿箱。

当前版本是 **云端版**：前端是纯静态 Vite SPA，数据、登录和文件都走 **Supabase**，托管在 **Vercel**：<https://yun-x-benzi-workbench.vercel.app/>。之前的 Express + 本地磁盘版本在 Git 历史中（提交 `7a82afe`）。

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

1. 在 Supabase SQL Editor 执行 [`supabase/schema.sql`](supabase/schema.sql)。它会创建表、RLS 策略、`library` / `submissions` 存储桶，并写入默认 Tag 库记录。如果只需要单独配置文件与图片的 Storage 桶和访问策略，可执行 [`supabase/storage.sql`](supabase/storage.sql)（需先有 `schema.sql` 中的 `public.is_admin()`）。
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

## 发布到 Vercel（连接 Supabase）

仓库根目录的 `vercel.json` 已写好构建配置和 SPA 回退（`/admin` 直接访问不会 404）：

| 配置项 | 值 |
| --- | --- |
| Framework preset | Vite |
| Install command | `pnpm install --frozen-lockfile` |
| Build command | `pnpm build:cloud` |
| Output directory | `dist` |
| Root directory | 仓库根目录 `/` |
| Node.js Version | `22.x`（可选） |

在 Vercel 项目的 **Settings → Environment Variables** 里，为 **Production**（需要的话也勾选 Preview / Development）添加以下三个变量，然后 **Deployments → 最新部署 → Redeploy**：

| 变量名 | 值从哪里来 | 注意 |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | 本地 `.env.supabase.local` 里同名键，或 Supabase → Project Settings → Data API → Project URL | 形如 `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 本地 `.env.supabase.local` 里同名键，或 Supabase → Project Settings → API Keys → Publishable key | 形如 `sb_publishable_...`，可以公开给浏览器 |
| `VITE_ADMIN_EMAIL` | 本地 `.env.supabase.local` 里同名键 | 必须是 Supabase Authentication 里已创建且已确认的管理员邮箱 |

**不要**把 `SUPABASE_SECRET_KEY` / `sb_secret_...` / `service_role` 配成 `VITE_*`，也不要把任何 secret key 放进 GitHub 或 Vercel 前端构建环境；前端只用 publishable key。生产环境变量修改后必须触发一次新的部署才会进入静态包。

部署完成后验证：

1. 打开 `https://<vercel-domain>/`，应能看到云端本子与封面，且没有「缺少 Supabase 配置」报错。
2. 打开 `https://<vercel-domain>/admin`，用 Supabase Auth 中管理员邮箱对应的密码登录，应能看到管理员后台顶栏和投稿箱。

`public/_redirects` 只对 Cloudflare Pages 生效，对 Vercel 无效；Vercel 由根目录的 `vercel.json` 处理 `/admin` 回退。

## 重要限制：Supabase Free

- 单文件上传上限 **50MB**；用 `pnpm build:cloud` 的云端版前端也会在超过时提示并拒绝。
- Storage 共 **1GB**，数据库 **500MB**；Free 项目一周无活动会被暂停，可在 Dashboard 手动恢复。
- 从本地迁移时，真实封面和元数据可以上传；**超过 50MB 的 ZIP 未上传到云端**，仅保留在本机原数据目录。大文件需升级 Supabase Pro，或拆分/改用其他对象存储。
- 公开投稿箱允许匿名投递文本、链接和最多 20 个文件；正式公开前请评估滥用、版权与内容风险。

## 测试与结构

- `src/api.ts`：云端数据层（Supabase Auth / Postgres / Storage）。
- `src/supabase.ts`：浏览器 Supabase 客户端，仅使用 public key。
- `supabase/schema.sql`：可重复执行的表结构、RLS 策略与存储桶初始化。
- `supabase/storage.sql`：只包含 `library` / `submissions` 两个 Storage 桶、50MB 限制与对应的 `storage.objects` RLS 策略。
- `server/`、`scripts/smoke-test.mjs`：旧本地 Express 版本保留参考，云端构建不会打包它们。

## 许可

MIT，见 [`LICENSE`](LICENSE)。
