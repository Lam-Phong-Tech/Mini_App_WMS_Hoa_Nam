// Khung chung cho các kịch bản của phần "hành vi"
const R=require('../rv.cjs');
const OUT=R.TMP+'/hanh-vi';
const sc=(p)=>p.evaluate(()=>{const a=[...document.querySelectorAll('.hn-page')];const e=a[a.length-1];return e?{top:Math.round(e.scrollTop),max:e.scrollHeight-e.clientHeight,path:location.pathname.replace('/zapps/qa','')+location.search,len:history.length}:null});
const to=(p,y)=>p.evaluate((y)=>{const a=[...document.querySelectorAll('.hn-page')];a[a.length-1].scrollTo(0,y)},y);
const toast=(p)=>p.evaluate(()=>[...document.querySelectorAll('.zaui-snackbar')].map(e=>e.innerText.replace(/\s+/g,' ')).filter(Boolean));
const sheets=(p)=>p.evaluate(()=>[...document.querySelectorAll('.hn-sheet:not(.is-closing)')].map(e=>(e.querySelector('h2,h3')||{}).textContent||e.className));
const run=(name,fn,opt={})=>(async()=>{const t0=Date.now();const s=await R.open({device:'phone',out:OUT,...opt});s.page.setDefaultTimeout(opt.timeout||6000);
 try{await fn(s,s.page)}catch(e){console.log('!!',name,e.message.split('\n').slice(0,6).join(' | '))}
 if(s.pageErrors.length)console.log('LOI TRANG:',s.pageErrors.slice(0,5));await s.context.close();console.log('--',name,((Date.now()-t0)/1000).toFixed(1)+'s')})();
const main=async(list)=>{for(const f of list)await f();await R.close()};
module.exports={R,flows:R.flows,OUT,sc,to,toast,sheets,run,main};
