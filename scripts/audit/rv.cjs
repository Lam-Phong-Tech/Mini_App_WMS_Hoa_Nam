/* Bộ rà giao diện dùng chung. Xem README.md cạnh tệp này. */
const fs=require('fs'),path=require('path');
const L=require('../qa/lib.cjs');
const {textZoom}=require('../qa/text-zoom.cjs');
const DEV={
  phone:{width:384,height:785,zoom:1.15},      // máy thật của người dùng: Android trong Zalo, cỡ chữ hệ thống 115%
  phone100:{width:384,height:785,zoom:1},
  s25u:{width:412,height:827,zoom:1},
  narrow:{width:360,height:716,zoom:1},
  tiny:{width:320,height:568,zoom:1.3},
  big:{width:384,height:785,zoom:1.5},
  tab:{width:820,height:1180,zoom:1},
  tabL:{width:1280,height:748,zoom:1},
};
// Viên nút "⋯ ✕" của Zalo vẽ đè lên trang như máy thật (cách trên 3px, cách phải 6px, 87×33px).
const capsule=`document.addEventListener('DOMContentLoaded',()=>{const c=document.createElement('div');c.id='zalo-capsule-mock';c.setAttribute('aria-hidden','true');
c.style.cssText='position:fixed;top:3px;right:6px;width:87px;height:33px;border-radius:17px;z-index:2147483647;pointer-events:none;display:flex;align-items:center;justify-content:space-around;font:700 16px/1 sans-serif;box-sizing:border-box';
c.innerHTML='<svg width="18" height="6"><g fill="currentColor"><circle cx="3" cy="3" r="2"/><circle cx="9" cy="3" r="2"/><circle cx="15" cy="3" r="2"/></g></svg><i style="width:1px;height:17px;background:currentColor;opacity:.2"></i><svg width="14" height="14" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>';
document.documentElement.appendChild(c);const t=()=>{const s=[...document.querySelectorAll('.hn-shell[data-tone]')].pop();const d=s&&s.dataset.tone==='dark';c.style.color=d?'#fff':'#111';c.style.background=d?'rgba(6,44,61,.85)':'rgba(255,255,255,.92)';c.style.border='1px solid '+(d?'rgba(255,255,255,.18)':'rgba(0,0,0,.1)')};t();setInterval(t,150)});`;
// Bridge giả để app chạy đúng nhánh "trong Zalo" (data-host="zalo"); mọi lời gọi gốc không trả lời.
const bridge=`window.ZJSBridge={callCustomAction(){}};`;
/** Mọi ảnh, bản dựng, dữ liệu tải về nằm ở .tmp/audit (không đưa lên git). */
const TMP=require('path').resolve(__dirname,'../../.tmp/audit');
const bodo=fs.readFileSync(__dirname+'/bodo.js','utf8');
let browser;
// Ảnh sản phẩm thật của máy chủ DEV (chỉ đọc, tải một lần rồi giữ trong that/img).
const {execFile}=require('child_process');const crypto=require('crypto');
const realImages=(context)=>context.route(/images\.bigk\.click/,async(route)=>{const url=route.request().url();const dir=TMP+'/that/img';fs.mkdirSync(dir,{recursive:true});const f=dir+'/'+crypto.createHash('md5').update(url).digest('hex');
  if(!fs.existsSync(f))await new Promise((done)=>execFile('curl',['-sS','--max-time','20','-o',f+'.tam',url],()=>{try{if(fs.statSync(f+'.tam').size>200)fs.renameSync(f+'.tam',f)}catch{}done()}));
  if(!fs.existsSync(f))return route.abort();const b=fs.readFileSync(f);const type=b[0]===0x89?'image/png':b.slice(8,12).toString()==='WEBP'?'image/webp':b[0]===0xff?'image/jpeg':'application/octet-stream';return route.fulfill({status:200,contentType:type,body:b}).catch(()=>undefined)});
async function open(o={}){
  const d=typeof o.device==='object'?o.device:DEV[o.device||'phone'];const zoom=o.zoom??d.zoom;
  browser=browser||await L.chromium.launch();
  const build=o.build||(o.slow?'slow':'fast');const server={origin:`http://127.0.0.1:${o.port||({fast:4320,slow:4321,off:4322,http:4323})[build]}`,base:'/zapps/qa',appId:'qa'};
  const seedFile=o.seed&&`${__dirname}/seeds/${o.seed}.json`;
  const storageState=seedFile?JSON.parse(fs.readFileSync(seedFile,'utf8').replaceAll('http://127.0.0.1:4310',server.origin)):undefined;
  const s=await L.openSession(browser,server,{...(build==='http'?{fakeApi:o.fakeApi??true}:{}),width:d.width,height:d.height,deviceScaleFactor:o.dpr??Number(process.env.DPR||2),reducedMotion:o.reducedMotion??'no-preference',storageState,
    initScript:`${o.zalo===false?'':bridge}${o.capsule===false?'':capsule}${zoom!==1?`(${textZoom})(${zoom});`:''}${o.initScript||''}`});
  if(build==='http')await realImages(s.context);
  s.dir=o.out||null;
  /** Chụp phần đang thấy. */
  s.shot=async(name)=>{const f=path.join(s.dir||'.',name+'.png');fs.mkdirSync(path.dirname(f),{recursive:true});await s.page.screenshot({path:f});if(process.env.BODO!=='0'){try{const r=await s.page.evaluate(([src,z])=>{if(!window.__bodo)(0,eval)(src);return window.__bodo(z)},[bodo,zoom]);fs.appendFileSync(path.join(s.dir||'.','_bodo.jsonl'),JSON.stringify({s:name,r})+'\n')}catch(e){fs.appendFileSync(path.join(s.dir||'.','_bodo.jsonl'),JSON.stringify({s:name,loi:String(e.message).slice(0,200)})+'\n')}}return f};
  /** Chụp cả trang theo từng khung màn (cuộn, chồng 140px). */
  s.shots=async(name,max=9)=>{const out=[];for(let i=0;i<max;i++){out.push(await s.shot(`${name}-${i}`));const more=await s.page.evaluate(()=>{const e=[...document.querySelectorAll('.hn-page')].pop();if(!e)return false;const a=e.scrollTop;e.scrollTop+=innerHeight-260;return e.scrollTop>a+6});if(!more)break;await s.page.waitForTimeout(850)}return out};
  return s;
}
const close=async()=>{if(browser)await browser.close();browser=null};
module.exports={...L,TMP,DEV,open,close,flows:L.flows};
