# 定投清单 v3

本地优先的打卡清单。核心必做、可选项、28 天热力图、缓冲、补卡、微信战报和 JSON 备份可以离线使用。

## 本地使用

直接打开 `index.html`。使用本机 HTTP 静态服务器可以验证 PWA 缓存。运行 `node --test` 验证日期、缓冲和同步合并。

## 可选邮箱同步

1. 在自己的 Neon 项目启用 Managed Auth，并将应用网站添加到 Auth 的可信来源。
2. 执行 `sync-schema.sql`。为应用创建专用数据库登录角色，只授予 `dingtou` schema 的 USAGE，以及同步表的 SELECT、INSERT、UPDATE。
3. 运行 `node build.mjs`。将 `dist/server/index.js` 部署到支持 Fetch API 的 Workers 环境，对所有同源路径使用该 Worker。
4. 通过运行环境配置 `NEON_AUTH_URL` 和 `DATABASE_URL`，分别指向 Managed Auth 的完整 URL 和专用角色的连接字符串。
5. 在试用账户完成验证码收信和两台设备同步。正式提供邮箱服务前，为 Neon Auth 配置自有 SMTP。

首次同步需确认合并。云端只保存打卡、启发、项目名称和连续记录所需的缓冲数据。头像和主题保留在设备，仍可通过 JSON 迁移。会话过期和断网时可以继续使用本机打卡。

运营汇总来自 `dingtou.daily_summary`。导入运营 Google Drive 时只导出 `day` 和 `checkins` 两列。
