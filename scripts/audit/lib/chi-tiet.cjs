const R=require('../rv.cjs');
const OUT=R.TMP+'/chi-tiet';
const P='/products/dev-preview-';
async function open(o={}){const s=await R.open({device:'phone',out:OUT,...o});s.page.setDefaultTimeout(6000);
  const p=s.page;
  s.ev=(f,a)=>p.evaluate(f,a);
  // rect của phần tử (trong trang trên cùng)
  s.rc=(sel,n=0)=>p.evaluate(([sel,n])=>{const pg=[...document.querySelectorAll('.hn-page')].pop();let l=[...(pg?pg.querySelectorAll(sel):[])];if(!l.length)l=[...document.querySelectorAll(sel)];const e=l[n];if(!e)return null;const r=e.getBoundingClientRect();const f=x=>Math.round(x*10)/10;return{x:f(r.left),y:f(r.top),w:f(r.width),h:f(r.height),r:f(r.right),b:f(r.bottom),t:(e.innerText||e.getAttribute('aria-label')||'').replace(/\s+/g,' ').slice(0,120)}},[sel,n]);
  s.sc=(v)=>p.evaluate((v)=>{const e=[...document.querySelectorAll('.hn-page')].pop();if(v!=null)e.scrollTop=v;return{top:Math.round(e.scrollTop),h:e.scrollHeight,c:e.clientHeight}},v);
  s.txt=(sel)=>p.evaluate((sel)=>{const pg=[...document.querySelectorAll('.hn-page')].pop();return[...((pg||document).querySelectorAll(sel))].map(e=>(e.innerText||'').replace(/\s+/g,' ').trim())},sel);
  s.w=(ms)=>p.waitForTimeout(ms);
  s.pic=async(n,clip)=>{const f=`${OUT}/${n}.png`;await p.screenshot({path:f,...(clip?{clip}:{})});return f};
  s.tap=(sel,n=0)=>p.locator(sel).nth(n).click();
  return s}
const run=(fn)=>fn().then(()=>R.close()).catch(async e=>{console.error('LOI',e.message.split('\n').slice(0,3).join(' | '));await R.close();process.exit(1)});
module.exports={R,open,run,P,OUT};
/* Phiên http chạy trên máy chủ giả trong máy, chặn mọi địa chỉ ngoài 127.0.0.1; ảnh thật lấy từ tệp đã lưu. */
const fs=require('fs'),crypto=require('crypto');
module.exports.openHttp=async(o={})=>{const s=await open({build:'http',...o});
 await s.context.route((u)=>!/^127\.0\.0\.1$/.test(u.hostname)&&!/\/api\/v1\/public\//.test(u.pathname),async(rt)=>{const u=rt.request().url();if(/images\.bigk\.click/.test(u)){const f=R.TMP+'/that/img/'+crypto.createHash('md5').update(u).digest('hex');if(fs.existsSync(f)){const b=fs.readFileSync(f);const type=b[0]===0x89?'image/png':b.slice(8,12).toString()==='WEBP'?'image/webp':'image/jpeg';return rt.fulfill({status:200,contentType:type,body:b}).catch(()=>{})}}return rt.abort().catch(()=>{})});
 return s};
const SPX=JSON.parse(fs.readFileSync(R.TMP+'/that/sp.json','utf8'));
module.exports.SP=SPX;
/* Mọi sản phẩm thật đều mở được trang chi tiết; liên quan = cùng danh mục, có ảnh đã lưu thì lên trước. */
module.exports.serveAll=(s,patch=()=>({}))=>{
 s.api.on(c=>/^\/products\/[^/]+$/.test(c.route)&&SPX.some(x=>c.route==='/products/'+x.slug),(c)=>{const x=SPX.find(i=>c.route==='/products/'+i.slug);return{json:s.api.envelope({...x,sku_id:x.id,specifications:{},variants:[],family:null,...patch(x)})}});
 s.api.on(c=>/\/related$/.test(c.route),(c)=>{const x=SPX.find(i=>c.route==='/products/'+i.slug+'/related');const L=x?SPX.filter(i=>i.category.code===x.category.code&&i!==x).slice(0,10):SPX.slice(1,11);return{json:s.api.envelope({items:L.map(i=>({...i,sku_id:i.id})),page_info:{limit:20,has_more:false,next_cursor:null}})}});
};
