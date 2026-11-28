# 文件下载站

一个把自己文件夹变成下载站的小站：文件丢进 `public/files`，页面自动列出来，点一下就能下载。
单页 HTML + 零依赖 Node 脚本，不需要数据库、不需要登录。

作者：新力 | 杨博骞 · 版本 v1.0.0 · © 2026 保留所有权利

---

## 目录结构

```
文件下载站/
├── public/
│   ├── index.html        # 站点页面（深色，搜索 / 筛选 / 排序 / 复制链接）
│   └── files/            # 放你要分享的文件，支持中文名
├── serve.js              # 本地服务器（实时扫描目录）+ 清单构建
├── scan.ps1              # Windows 版清单生成器（不用装 Node）
└── README.md
```

## 三种用法

### 1. 本机直接跑（推荐，最省事）

```
node serve.js
```

打开 http://localhost:8080 即可。文件丢进 `public/files`，**刷新页面就出现**，不用重启。
改端口：`node serve.js --port 9000`。

页面优先读 `/api/list`，所以是实时扫描；没有 Node 时自动降级读 `files.json`，再降级读页面内联清单。

### 2. 双击看 / 静态托管

```
node serve.js --build     # 或：右键运行 scan.ps1
```

生成 `public/files.json`，同时把清单内联写回 `index.html`（因为 `file://` 下浏览器禁止 fetch 本地 JSON）。
之后直接双击 `public/index.html` 就能看到列表，下载走相对路径。

### 3. 部署到 Cloudflare Pages

- 构建命令：`node serve.js --build`
- 输出目录：`public`
- 每次 push 后自动重扫目录，新文件自动出现在线上

也可以本地先跑一次 `scan.ps1`，然后把 `public/` 整个目录拖进 Cloudflare Pages 上传。

### 4. 自有服务器（Nginx）

```nginx
server {
    listen 80;
    root /var/www/file-site/public;
    index index.html;
    autoindex off;              # 不要暴露目录原始列表
    location /files/ {
        add_header Content-Disposition inline;
        add_header Accept-Ranges bytes;
    }
}
```

上传前先跑一次清单生成，`/files/` 里的文件就能正常列出来。

## 已实现

- 深色单页，响应式：手机单列、桌面一行
- 按扩展名自动识别类型并配图标（文档 / 表格 / 幻灯片 / 图片 / 压缩包 / 音视频 / 代码 / 程序）
- 搜索实时过滤并高亮命中片段（按 `/` 快速聚焦，Esc 清空）
- 分类筛选、四种排序（时间 / 名称 / 大小 / 版本号）+ 升降序切换
- 顶部统计：文件总数、合计体积、当前显示数

## 修改器栏与版本号

「修改器」是一个独立分类，判定规则：

- 文件名含 `修改器`、`修改工具`、`作弊器`、`作弊表`、`金手指`、`内置菜单`、`存档修改`、`trainer`、`cheat`、`mod` 等词
- 或扩展名是 `.ct`（Cheat Engine 表）

列表第三列是**版本号**，从文件名自动读取，不依赖任何配置：

| 文件名 | 读出 |
| --- | --- |
| `游戏修改器 v1.2.3.exe` | `v1.2.3` |
| `存档修改器 [2.0].exe` | `v2.0` |
| `CheatEngine 7.4.ct` | `v7.4` |
| `TypingBot-v2.0.1-Beta.zip` | `v2.0.1` |
| `英语 人教版 七年级 上册 2024版.pdf` | `—`（不认作版本） |

支持 `v` / `ver` / `version` / `版本` 前缀、方括号 `[1.2]`、纯净 `7.4`；文件名里没有版本号就显示 `—`，不会把年份、册数误当版本。排序里选「版本号」按数字逐段比较，`v7.4` 排在 `v2.0.1` 之前。
- 点整行复制该文件的绝对下载链接；点「下载」按钮直接保存（保留原文件名）
- `serve.js` 支持断点续传（Range 206），大文件下载不中断；做了路径穿越与目录浏览防护
- 空状态会明确告诉你当前用的是哪个数据源、下一步该做什么

## 说明

- 只扫描 `public/files` 的**第一层**，不递归子目录；隐藏文件（`.` 开头）会被忽略
- 页面是完全公开的，谁拿到链接都能下载；要真正控权限得上 Cloudflare Access 或自建登录
- 中文文件名通过 URL 编码传递，`Content-Disposition` 带 `filename*=UTF-8''…`，不会下成乱码
- 站点名、页脚署名在 `index.html` 里改（`siteTitle` / 页脚 `b` 标签）
