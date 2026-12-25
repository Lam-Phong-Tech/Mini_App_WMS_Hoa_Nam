// Dò trang tự nhảy: đặt vị trí cuộn từng nấc rồi xem có bị trôi không.
const R=require('../rv.cjs');const [,,device='phone',build='fast',...only]=process.argv;
const routes=['/home','/categories','/products','/products?sort=best_selling','/search?q=may','/products/dev-preview-dcpl2045','/products/dev-preview-d020501','/cart','/orders','/orders/PV-000001','/saved','/recent','/requests','/help','/contact','/compare','/selection','/quote?source=contact&topic=bulk'];
(async()=>{const s=await R.open({device,build,out:R.TMP,seed:'full'});const p=s.page;p.setDefaultTimeout(8000);let bad=0;
  for(const r of routes){if(only.length&&!only.includes(r))continue;await s.go(r,1100);const max=await p.evaluate(()=>{const e=document.querySelector('.hn-page');return e.scrollHeight-e.clientHeight});const o=[];
    for(let y=170;y<Math.min(max,5200);y+=233){await p.evaluate((v)=>{document.querySelector('.hn-page').scrollTop=v},y);await p.waitForTimeout(140);const a=await p.evaluate(()=>Math.round(document.querySelector('.hn-page').scrollTop));if(Math.abs(a-y)>2)o.push(y+'→'+a)}
    bad+=o.length;console.log(r,'dài',max,o.length?'NHẢY '+o.join('  '):'yên')}
  console.log(device,build,'số lần nhảy',bad);await R.close();
})().catch(async e=>{console.error(e);await R.close();process.exit(1)});
