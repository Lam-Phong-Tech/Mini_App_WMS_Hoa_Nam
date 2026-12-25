// Đo xô lệch bố cục (layout shift) lúc các phần dữ liệu về lần lượt. node cls.cjs <build> <trễ ms> <route...>
const R=require('../rv.cjs');const path=require('path');
const [,,build='http',tre='700',...routes]=process.argv;
(async()=>{
  const out=path.join(R.TMP,'khoidong');
  for(const route of routes.length?routes:['/home']){
    const s=await R.open({device:'phone',build,out,dpr:1,initScript:`window.__cls=[];new PerformanceObserver((l)=>{for(const e of l.getEntries()){if(e.hadRecentInput)continue;window.__cls.push({t:Math.round(e.startTime),v:+e.value.toFixed(4),n:(e.sources||[]).slice(0,4).map(x=>{const n=x.node&&(x.node.nodeType===1?x.node:x.node.parentElement);return (n?n.tagName.toLowerCase()+'.'+String(n.className&&n.className.baseVal!==undefined?n.className.baseVal:n.className).split(' ').slice(0,2).join('.'):'?')+' '+Math.round(x.previousRect.y)+'→'+Math.round(x.currentRect.y)+' h'+Math.round(x.previousRect.height)+'→'+Math.round(x.currentRect.height)})})}}).observe({type:'layout-shift',buffered:true});`});
    if(s.api){let n=0;s.api.on(()=>true,async(c,d)=>{const i=n++;await new Promise(r=>setTimeout(r,+tre+(i%4)*180));return d(c)});}
    const t0=Date.now();s.page.goto(`http://127.0.0.1:${{fast:4310,slow:4311,off:4312,http:4313}[build]}/zapps/qa${route}`,{waitUntil:'commit'}).catch(()=>{});
    const ten=`cls-${build}-${route.replace(/\W+/g,'_')}`;
    for(const m of (process.env.MOC||'300,900,1500,2100,2700,3300,4200,5200').split(',').map(Number)){const con=m-(Date.now()-t0);if(con>0)await new Promise(r=>setTimeout(r,con));await s.page.screenshot({path:`${out}/${ten}-${String(m).padStart(5,'0')}.png`}).catch(()=>{});}
    const cls=await s.page.evaluate(()=>window.__cls);console.log('==',route,build,'tổng',cls.reduce((a,b)=>a+b.v,0).toFixed(3));cls.forEach(c=>console.log(' ',c.t+'ms',c.v,c.n.join(' | ')));
    await s.context.close();
  }
  await R.close();
})().catch(e=>{console.log(String(e.message).split('\n')[0]);process.exit(1)});
