/**
 * 文件下载站 · 本地服务 + 清单构建（零依赖）
 *
 * 用法：
 *   node serve.js                      启动本地站点，实时扫描 public/files
 *   node serve.js --port 9000          指定端口
 *   node serve.js --build              只生成 public/files.json（静态托管用）
 *
 * 作者：新力 | 杨博骞   © 2026
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const url = require('url');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const FILES = path.join(PUBLIC, 'files');
const MANIFEST = path.join(PUBLIC, 'files.json');

const args = process.argv.slice(2);
const wantBuild = args.includes('--build');
const portArg = args.indexOf('--port');
const PORT = portArg > -1 ? Number(args[portArg + 1]) : Number(process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime'
};

function mtimeStr(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 扫描 public/files，返回按名称排序的文件清单（只扫一层，忽略隐藏文件与子目录） */
function scan() {
  if (!fs.existsSync(FILES)) return [];
  return fs.readdirSync(FILES, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => {
      const st = fs.statSync(path.join(FILES, e.name));
      return { name: e.name, size: st.size, mtime: mtimeStr(st.mtime) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
}

function build() {
  if (!fs.existsSync(PUBLIC)) {
    console.error(`未找到目录：${PUBLIC}`);
    process.exit(1);
  }
  const files = scan();
  fs.writeFileSync(
    MANIFEST,
    JSON.stringify({ updated: mtimeStr(new Date()), source: 'scan', files }, null, 2),
    'utf8'
  );
  const total = files.reduce((s, f) => s + f.size, 0);
  console.log(`已生成 ${path.relative(ROOT, MANIFEST)}：${files.length} 个文件，合计 ${(total / 1024).toFixed(1)} KB`);
  files.slice(0, 20).forEach((f) => console.log(`  · ${f.name}  ${(f.size / 1024).toFixed(1)} KB  ${f.mtime}`));
  if (files.length > 20) console.log(`  … 其余 ${files.length - 20} 个`);
}

/** 把请求路径解析成 public 下的真实路径，并挡住穿越 */
function resolvePath(reqPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(reqPath.split('?')[0]);
  } catch (e) {
    return null;
  }
  if (decoded.indexOf('\0') > -1) return null;
  const target = path.normalize(path.join(PUBLIC, decoded));
  if (target !== PUBLIC && !target.startsWith(PUBLIC + path.sep)) return null;
  return target;
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function serveFile(req, res, filePath) {
  const st = fs.statSync(filePath);
  const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  const name = path.basename(filePath);
  const underFiles = filePath.startsWith(FILES + path.sep);
  const disp = (underFiles ? 'attachment' : 'inline') + "; filename*=UTF-8''" + encodeURIComponent(name);

  // 支持断点续传，大文件下载更稳
  const range = req.headers.range;
  if (range && /^bytes=\d*-?\d*$/.test(range.trim())) {
    const [startStr, endStr] = range.replace('bytes=', '').split('-');
    let start = startStr ? Number(startStr) : 0;
    let end = endStr ? Number(endStr) : st.size - 1;
    if (isNaN(start) || isNaN(end) || start > end || start >= st.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      return res.end();
    }
    end = Math.min(end, st.size - 1);
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Range': `bytes ${start}-${end}/${st.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Disposition': disp
    });
    return fs.createReadStream(filePath, { start, end }).pipe(res);
  }

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': st.size,
    'Accept-Ranges': 'bytes',
    'Content-Disposition': disp,
    'Cache-Control': 'no-cache'
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const pathname = url.parse(req.url).pathname || '/';

  if (pathname === '/api/list') {
    const files = scan();
    return sendJson(res, 200, {
      updated: mtimeStr(new Date()),
      total: files.length,
      files: files.map((f) => Object.assign({ url: 'files/' + encodeURIComponent(f.name) }, f))
    });
  }

  let target = resolvePath(pathname);
  if (!target) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Bad Request');
  }

  if (pathname.endsWith('/')) target = path.join(target, 'index.html');

  let st;
  try {
    st = fs.statSync(target);
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404 · 文件不存在');
  }

  // 不做目录列表，目录只回 index.html
  if (st.isDirectory()) {
    const idx = path.join(target, 'index.html');
    if (fs.existsSync(idx)) return serveFile(req, res, idx);
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('403 · 目录不可浏览');
  }

  serveFile(req, res, target);
});

if (wantBuild) {
  build();
} else {
  if (!fs.existsSync(FILES)) fs.mkdirSync(FILES, { recursive: true });
  server.listen(PORT, () => {
    const n = scan().length;
    console.log('');
    console.log('  文件下载站已启动');
    console.log(`  页面   http://localhost:${PORT}/`);
    console.log(`  目录   ${path.relative(ROOT, FILES)}  （当前 ${n} 个文件）`);
    console.log('  把文件丢进该目录，刷新浏览器即可看到；Ctrl+C 停止');
    console.log('');
  });
}
