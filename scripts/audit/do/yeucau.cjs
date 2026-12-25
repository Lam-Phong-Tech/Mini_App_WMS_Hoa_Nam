// Form yêu cầu và đơn hàng, máy chủ giả lập lỗi. node yeucau.cjs [cảnh]
const {R,sc,toast,run,main}=require('../lib/hanh-vi.cjs');
const dev=process.env.MAY||'phone';const OUT=R.TMP+'/yeucau';require('fs').mkdirSync(OUT,{recursive:true});
const bar=(p)=>p.evaluate(()=>[...document.querySelectorAll('.hn-page')].pop().querySelector('.action-bar')?.innerText.replace(/\s+/g,' '));
const only=process.argv[2];
const pick=async(s,p,n=2)=>{await s.go('/selection',2500);for(let i=0;i<n;i++)await p.locator('.pick-row').nth(i).click();await p.locator('.action-bar .order-button').click();await p.waitForSelector('.lead-form')};
const fill=async(p)=>{await p.fill('#quote-full_name','Nguyễn Văn An');await p.fill('#quote-phone','0901234567')};
const S={
 'config':async(s,p)=>{s.api.on((c)=>c.route==='/config',()=>({status:500,json:s.api.failure('INTERNAL_ERROR')}));await pick(s,p);await fill(p);await p.click('.lead-form button[type=submit]');for(const w of [300,3000]){await p.waitForTimeout(w);console.log(await bar(p))}await s.shot('config-'+dev);s.api.on((c)=>c.route==='/config',(c,d)=>d(c));await p.click('.lead-form button[type=submit]');await p.waitForTimeout(3000);console.log(await sc(p),await p.locator('.lead-success').count())},
 'cham':async(s,p)=>{await pick(s,p);s.api.on((c)=>c.route==='/products'&&/product_ids|ids/.test(JSON.stringify(c)),(c,d)=>({...d,delayMs:2500}));await fill(p);await p.reload()},
 'gone':async(s,p)=>{await s.go('/selection',2500);for(let i=0;i<2;i++)await p.locator('.pick-row').nth(i).click();
   let da=null;s.api.on((c)=>c.route.startsWith('/products/by-ids')||(c.route==='/products'&&/ids/.test(c.url)),(c,d)=>{const j=JSON.parse(JSON.stringify(d(c).json));da=da||j.data.items[0].id;const n=j.data.items.length;j.data.items=j.data.items.filter(x=>x.id!==da);j.data.missing_ids=n===j.data.items.length?[]:[da];return {status:200,json:j,delayMs:1500}});
   await p.locator('.action-bar .order-button').click();await p.waitForSelector('.lead-form');await fill(p);console.log('dang hoi',await bar(p));await p.click('.lead-form button[type=submit]');await p.waitForTimeout(150);console.log(await bar(p));await p.waitForTimeout(2200);console.log(await bar(p));await s.shot('gone-'+dev);
   await p.locator('.quote-goods__gone button').click();await p.waitForTimeout(2500);console.log(await bar(p));await p.click('.lead-form button[type=submit]');await p.waitForTimeout(2500);console.log(await p.locator('.lead-success').count());await s.shot('xong-'+dev)},
};
main(Object.entries(S).filter(([k])=>k!=='cham'&&(!only||k===only)).map(([k,f])=>()=>run(k,async(s,p)=>{s.api.on((c)=>c.route==='/quote-requests'&&c.method==='POST',(c)=>({status:201,json:s.api.envelope({request_id:'01a07c56-2f4b-737b-9170-0bf423e9ff11',id:'01a07c56-2f4b-737b-9170-0bf423e9ff11',status:'RECEIVED'})}));await f(s,p)},{build:'http',device:dev,out:OUT})));
