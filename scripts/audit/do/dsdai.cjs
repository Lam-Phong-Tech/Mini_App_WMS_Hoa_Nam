// Danh sách dài với 933 sản phẩm thật: tải thêm, qua mốc 80, quay lại từ chi tiết. node dsdai.cjs <máy> [ds|tim|loc]
const R=require('../lib/offline.cjs');const OUT=R.TMP+'/dsdai';process.env.BODO='0';
const dev=process.argv[2]||'phone';const viec=process.argv.slice(3);const co=(x)=>!viec.length||viec.includes(x);
const May={phone:{width:384,height:785,zoom:1.15},tiny:{width:320,height:568,zoom:1.3},big:{width:384,height:785,zoom:1.5},tab:{width:820,height:1180,zoom:1},tabL:{width:1280,height:748,zoom:1}};
const CARD='.product-card,.result-row';
const st=(p,id)=>p.evaluate(([id,CARD])=>{const e=[...document.querySelectorAll('.hn-page')].pop();const c=id&&[...document.querySelectorAll(CARD)].find(c=>c.dataset.card===id);return {top:Math.round(e.scrollTop),cao:e.scrollHeight,y:c?Math.round(c.getBoundingClientRect().y):null,the:document.querySelectorAll(CARD).length,loai:document.querySelector('.virtual-rows')?'dài':'thường',dem:document.querySelector('.catalogue-count')?.innerText}},[id,CARD]);
const giua=(p)=>p.evaluate((CARD)=>[...document.querySelectorAll(CARD)].find(c=>c.getBoundingClientRect().y>90)?.dataset.card,CARD);
const bottom=(p)=>p.evaluate(()=>{const e=[...document.querySelectorAll('.hn-page')].pop();e.scrollTop=e.scrollHeight});
(async()=>{
  if(co('ds')){const s=await R.openReal({device:May[dev],out:OUT,tre:200,port:4323});const p=s.page;p.setDefaultTimeout(7000);
    await s.go('/products',1500);
    for(let i=1;i<=5;i++){await bottom(p);await p.waitForTimeout(600);const id=await giua(p);const a=await st(p,id);await p.locator('.catalogue-list-footer .order-button').click();await p.waitForTimeout(1100);const b=await st(p,id);console.log(dev,'xem thêm',i,`thẻ đang xem ${a.y} → ${b.y}`,JSON.stringify(b))}
    for(const top of [7000,2500]){
      // lướt từng đoạn như tay thật
      await p.evaluate(async(top)=>{const e=[...document.querySelectorAll('.hn-page')].pop();while(Math.abs(e.scrollTop-top)>300){e.scrollTop+=Math.sign(top-e.scrollTop)*260;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}e.scrollTop=top},top);await p.waitForTimeout(500);
      const id=await giua(p);const a=await st(p,id);await p.locator(`[data-card="${id}"] .product-card__link`).first().click({position:{x:40,y:60}});await p.waitForTimeout(1300);await p.goBack();const ra=[];for(const t of [120,250,500,900]){await p.waitForTimeout(t);ra.push((await st(p,id)).y)}
      console.log(dev,'quay lại từ',top,`trước ${a.y}, sau`,ra.join(' '),JSON.stringify(await st(p,id)));
    }
    await s.shot(`dsdai-${dev}`);await s.context.close()}
  if(co('tim')){const s=await R.openReal({device:May[dev],out:OUT,tre:200,port:4323});const p=s.page;p.setDefaultTimeout(7000);
    await s.go('/search?q=may',1600);let truoc=null,nhay=[];for(let i=0;i<22;i++){const id=await giua(p);const a=await st(p,id);await p.evaluate(()=>{const e=[...document.querySelectorAll('.hn-page')].pop();e.scrollTop+=700});await p.waitForTimeout(420);const b=await st(p,null);if(b.top<a.top)nhay.push([a.top,b.top]);truoc=b;if(b.the>=0&&b.loai==='dài'&&i>14)break}
    console.log(dev,'tìm: nhảy ngược',JSON.stringify(nhay),JSON.stringify(truoc));
    const id=await giua(p);const a=await st(p,id);await p.locator(`[data-card="${id}"] .result-row__open`).first().click();await p.waitForTimeout(1300);await p.goBack();const ra=[];for(const t of [120,250,500,900]){await p.waitForTimeout(t);ra.push((await st(p,id)).y)}console.log(dev,'tìm: quay lại',`trước ${a.y}, sau`,ra.join(' '));
    await s.shot(`timdai-${dev}`);await s.context.close()}
  if(co('loc')){const s=await R.openReal({device:May[dev],out:OUT,tre:200,port:4323});const p=s.page;p.setDefaultTimeout(9000);
    await s.go('/products?stock=PREORDER',2600);console.log(dev,'lọc đặt trước',JSON.stringify(await st(p,null)));for(let i=0;i<3;i++){await p.locator('.catalogue-list-footer .order-button').click();await p.waitForTimeout(150);const chu=await p.locator('.catalogue-list-footer .order-button').innerText().catch(()=>'-');await p.waitForFunction(()=>!/Đang tải/.test(document.querySelector('.catalogue-list-footer')?.innerText||''));console.log('  bấm',i+1,chu,JSON.stringify(await st(p,null)))}
    await s.go('/search?q=khoan&stock=PREORDER',2000);console.log(dev,'tìm khoan đặt trước',JSON.stringify(await st(p,null)));for(let i=0;i<6;i++){await bottom(p);await p.waitForTimeout(600)}console.log('  cuộn hết',JSON.stringify(await st(p,null)),await p.evaluate(()=>document.querySelector('.search-screen__progress')?.innerText));
    await s.shot(`locdai-${dev}`);await s.context.close()}
  await R.close();
})().catch(async e=>{console.log(String(e.message).split('\n')[0]);await R.close();process.exit(1)});
