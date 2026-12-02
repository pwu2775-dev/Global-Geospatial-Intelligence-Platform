// 在线演示的 Protomaps 同源代理（Cloudflare Pages Function）。
// 桌面版 / 开发服务器由后端 /api/v1/map/protomaps/{date}.pmtiles 完成同一件事（backend/app/api/v1/map.py）：
// build.protomaps.com 的 CORS 不放行我们的域名，浏览器无法直连，只能同源转发带界 Range 的读取。
// 归档整份上百 GB，所以必须带有界 Range，单次上限 8 MB；响应交给 Cloudflare 边缘缓存。
const MAX_RANGE = 8 * 1024 * 1024;
const PASS = ["content-type", "content-range", "etag", "last-modified", "accept-ranges"];

function bad(status, error) {
  return new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json" } });
}

export async function onRequestGet({ request, params }) {
  const file = Array.isArray(params.file) ? params.file[0] : params.file;
  const m = /^(\d{8})\.pmtiles$/.exec(file || "");
  if (!m) return bad(400, "invalid build name");
  const rm = /^bytes=(\d+)-(\d+)$/.exec((request.headers.get("range") || "").trim());
  if (!rm) return bad(416, "bounded Range header required");
  const start = Number(rm[1]);
  const end = Number(rm[2]);
  if (end < start || end - start + 1 > MAX_RANGE) return bad(416, "bounded Range header required");

  const upstream = await fetch(`https://build.protomaps.com/${m[1]}.pmtiles`, {
    headers: { Range: `bytes=${start}-${end}` },
    cf: { cacheEverything: true, cacheTtl: 86400 },
  });
  if (upstream.status === 404) return bad(404, "build not found");
  if (upstream.status !== 206) return bad(502, "upstream rejected");
  const declared = Number(upstream.headers.get("content-length") || 0);
  if (declared > end - start + 1) return bad(502, "upstream ignored Range");

  const headers = new Headers();
  for (const k of PASS) if (upstream.headers.has(k)) headers.set(k, upstream.headers.get(k));
  headers.set("cache-control", "public, max-age=86400");
  return new Response(upstream.body, { status: 206, headers });
}
