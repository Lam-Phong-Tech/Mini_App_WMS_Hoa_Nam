// Phục vụ một bản dựng: node serve1.cjs <thư mục> <cổng>
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const BASE='/zapps/qa',FILES='/zadn/zapps/qa/1';const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon'};
const run=(dir,port)=>http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const inF=p.startsWith(FILES+'/');const f=inF?path.join(dir,p.slice(FILES.length)):path.join(dir,'index.html');
 const ok=inF?f.startsWith(dir)&&fs.existsSync(f)&&!fs.statSync(f).isDirectory():!/\.(webp|png|svg|js|css|json|woff2?|ttf|ico)$/.test(p);if(!ok){r.writeHead(404);return r.end()}
 const b=inF?fs.readFileSync(f):Buffer.from(fs.readFileSync(f,'utf8').replaceAll('"./assets/',`"${FILES}/assets/`).replace(/<link rel="icon"[^>]*>/,''));const t=MIME[path.extname(f)]||'application/octet-stream';const z=/text|javascript|json|svg/.test(t);
 r.writeHead(200,{'Content-Type':t,...(z?{'Content-Encoding':'gzip'}:{}),'Cache-Control':'no-store'});r.end(z?zlib.gzipSync(b):b)}).listen(port,'127.0.0.1');
run(require('path').resolve(process.argv[2]),Number(process.argv[3]));
