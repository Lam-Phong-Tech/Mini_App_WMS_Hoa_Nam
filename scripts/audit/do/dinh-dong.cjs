// Tìm chữ nhiều dòng bị dính dòng (giãn dòng / cỡ chữ < 1.2) và khung cắt mất dấu ở cỡ chữ to.
const R=require('../rv.cjs');
const [,,zoom='1.3']=process.argv;
const probe=()=>{const out=[];const seen=new Set();
  const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(w.nextNode()){const n=w.currentNode;if(!n.textContent.trim())continue;const e=n.parentElement;if(!e||seen.has(e))continue;seen.add(e);const cs=getComputedStyle(e);const r=e.getBoundingClientRect();if(!r.width||!r.height||cs.visibility==='hidden')continue;
    const fs=parseFloat(cs.fontSize);const range=document.createRange();range.selectNodeContents(n);const rects=[...range.getClientRects()].filter(x=>x.width>1);const tops=[...new Set(rects.map(x=>Math.round(x.top)))].sort((a,b)=>a-b);
    let pitch=null;if(tops.length>1){pitch=Math.min(...tops.slice(1).map((t,i)=>t-tops[i]).filter(x=>x>4));}
    if(pitch&&pitch/fs<1.2)out.push(`DÍNH ${(pitch/fs).toFixed(2)} ${e.className||e.tagName} "${n.textContent.trim().slice(0,40)}"`);
    const lh=parseFloat(cs.lineHeight);if(lh&&lh/fs<1.1&&tops.length===1&&!/svg/i.test(e.tagName)&&fs>11){let p=e,cut=false;while(p&&p!==document.body){const pc=getComputedStyle(p);if(/hidden|clip/.test(pc.overflowY)&&p.getBoundingClientRect().height<fs*1.25){cut=true;break}p=p.parentElement}if(cut)out.push(`CẮT DẤU ${(lh/fs).toFixed(2)} ${e.className||e.tagName} "${n.textContent.trim().slice(0,40)}"`)}
  }return [...new Set(out)]};
(async()=>{const s=await R.open({device:{width:384,height:785,zoom:+zoom},seed:'full',dpr:1});const {page}=s;const all=new Map();
  const note=async(where)=>{for(const l of await page.evaluate(probe)){if(!all.has(l))all.set(l,[]);all.get(l).push(where)}};
  for(const r of ['/home','/categories','/products','/search','/search?q=khoan','/products/dev-preview-d020501','/products/dev-preview-dcmy125','/cart','/contact','/orders','/orders/PV-000001','/orders/PV-000002','/recent','/saved','/compare','/requests','/help','/quote?source=contact','/selection','/system','/duong-dan-la']){
    await s.go(r,900);await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));await note(r);}
  await s.go('/products/dev-preview-djz03-6',900);await page.locator('.pd-tool').nth(1).click().catch(()=>{});await page.waitForTimeout(700);await note('toast so sánh');
  await s.go('/products',900);await page.locator('.catalogue-tools button').last().click().catch(()=>{});await page.waitForTimeout(700);await note('tấm lọc');
  console.log('chữ',zoom,':',all.size,'điểm');for(const [k,v] of all)console.log(' ·',k,'←',v.slice(0,3).join(', '),v.length>3?`(+${v.length-3})`:'');
  await R.close()})().catch(e=>{console.log(String(e.message).split('\n')[0]);process.exit(1)});
