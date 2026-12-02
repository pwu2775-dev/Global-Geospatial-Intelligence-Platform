// Yandex 站长验证文件：Pages 会把 /x.html 重定向成 /x，函数直接按原路径返回 200。
const BODY = `<html>
    <head>
        <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    </head>
    <body>Verification: a75b5c7fe5492eec</body>
</html>`;

export function onRequestGet() {
  return new Response(BODY, { headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=3600" } });
}
