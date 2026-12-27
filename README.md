# 日有所积

本地优先的打卡清单。核心必做、可选项、28 天热力图、缓冲、补卡、微信战报和 JSON 备份可以离线使用。

[生成今天的战报](https://checkin.bymantou.com/) · [直接编辑微信打卡文案](https://checkin.bymantou.com/#draft)

第一次粘贴自己的打卡格式。「复制文案」只复制文字，「打卡并复制」同时记下今天的进度。同一天重复操作只计一次。下次在同一浏览器打开空白编辑框，点「沿用上次」即可接着写。

上次复制的文案单独保存在当前浏览器，不随打卡备份或账号同步迁移。[旧版定投清单](https://dca.bymantou.com/editor)有独立记录，想继续用原来的三项记录可以直接打开旧版。

## 本地使用

直接打开 `index.html`。使用本机 HTTP 静态服务器可以验证 PWA 缓存。运行 `node --test` 验证日期、缓冲和同步合并。

## 发布前检查

用 Node.js 24 运行 `node --test` 和 `node build.mjs`。如需验证手机交互，在临时工作副本中安装 Playwright 和 Chromium，再执行以下命令。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/check-draft.mjs
```

检查使用构建产物和临时浏览器，所有同步接口均在本机模拟。发布前另行确认线上服务配置与回退版本。2026-12-27 已逐字节核对正式站的 10 个前端文件，服务端实现仍以仓库记录为准。

## 可选邮箱同步

1. 在自己的 Neon 项目启用 Managed Auth，并将应用网站添加到 Auth 的可信来源。
2. 执行 `sync-schema.sql`。为应用创建专用数据库登录角色，只授予 `dingtou` schema 的 USAGE，以及同步表的 SELECT、INSERT、UPDATE。
3. 运行 `node build.mjs`。将 `dist/server/index.js` 部署到支持 Fetch API 的 Workers 环境，对所有同源路径使用该 Worker。
4. 通过运行环境配置 `NEON_AUTH_URL` 和 `DATABASE_URL`，分别指向 Managed Auth 的完整 URL 和专用角色的连接字符串。
5. 在试用账户完成验证码收信和两台设备同步。正式提供邮箱服务前，为 Neon Auth 配置自有 SMTP。

首次同步需确认合并。云端只保存打卡、启发、项目名称和连续记录所需的缓冲数据。头像和主题保留在设备，仍可通过 JSON 迁移。会话过期和断网时可以继续使用本机打卡。

运营汇总来自 `dingtou.daily_summary`。导入运营 Google Drive 时只导出 `day` 和 `checkins` 两列。
