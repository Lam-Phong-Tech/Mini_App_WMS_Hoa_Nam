/* node scenes-hiem.cjs <device> <nhóm|all> <outDir> — những trạng thái ít gặp. Nhóm: mang, loi, donloi, trangthai, gio, khac, banphim, ngoaigio */
const path=require('path');const R=require('./rv.cjs');const {flows}=R;
const [device='phone',which='all',root=path.join(R.TMP,'hiem')]=process.argv.slice(2);
const out=(g)=>path.join(root,device,g);
const mk=(s,g)=>{let n=0;s.page.setDefaultTimeout(7000);return async(name,fn,{scroll=0,wait=600,shot=true}={})=>{n+=1;const id=`${String(n).padStart(2,'0')}-${name}`;
  try{if(fn)await fn();if(wait)await s.page.waitForTimeout(wait);if(shot){if(scroll)await s.shots(id,scroll);else await s.shot(id)}}
  catch(e){console.log(device,g,id,'HỎNG',e.message.split('\n')[0].slice(0,160));await s.shot(id+'-HONG').catch(()=>{})}}};
const top=(s)=>s.page.evaluate(()=>{const e=[...document.querySelectorAll('.hn-page')].pop();if(e)e.scrollTop=0});
const bottom=(s)=>s.page.evaluate(()=>{const e=[...document.querySelectorAll('.hn-page')].pop();if(e)e.scrollTop=99999});
const clock=(iso)=>`(()=>{const D=Date;const t=D.parse('${iso}');const b=D.now();class F extends D{constructor(...a){if(a.length)super(...a);else super(t+(D.now()-b))}static now(){return t+(D.now()-b)}}window.Date=F})();`;
const D={drill:'/products/dev-preview-dcpl2045',tier:'/products/dev-preview-d020501',pre:'/products/dev-preview-dcmy125',noprice:'/products/dev-preview-d211508'};
const G={
  async mang(){
    let s=await R.open({device,out:out('mang')});let st=mk(s,'mang');
    await st('trang-chu',async()=>{await s.go('/home',1200);await s.context.setOffline(true)},{wait:900});
    await st('thu-lai-dang-thu',()=>s.page.locator('.offline-strip button').click(),{wait:150});
    await st('thu-lai-van-mat',null,{wait:1300});
    await s.context.setOffline(false);await s.context.close();
    s=await R.open({device,out:out('mang'),seed:'cart'});st=mk(s,'mang');
    await st('co-gio-nho',async()=>{await s.go('/home',1200);await s.context.setOffline(true)},{wait:900});
    await s.context.setOffline(false);
    await st('chi-tiet',async()=>{await s.go(D.drill,1200);await s.context.setOffline(true)},{wait:900});
    await st('chi-tiet-cuoi',()=>bottom(s),{wait:500});
    await s.context.setOffline(false);
    await st('gio',async()=>{await s.go('/cart',1200);await s.context.setOffline(true)},{wait:900});
    await st('gio-cuoi',()=>bottom(s),{wait:500});
    await st('gio-mo-tam',async()=>{await top(s);await s.page.locator('.order-row--recipient').click()},{wait:1100});
    await s.context.setOffline(false);
    await st('ho-tro',async()=>{await s.go('/contact',1200);await s.context.setOffline(true)},{wait:900});
    await s.context.setOffline(false);
    await st('co-mang-lai',null,{wait:1200});
    await s.context.close();
    s=await R.open({device,out:out('mang'),build:'http'});st=mk(s,'mang');
    s.api.on(()=>true,()=>({abort:true}));
    await st('mo-app-khi-mat-mang',()=>s.go('/home',1500));
    await st('mo-app-thu-lai',()=>s.page.locator('.hn-empty .order-button, .system-state .order-button').first().click(),{wait:300});
    await st('mo-gio-khi-mat-mang',()=>s.go('/cart',1500));
    await st('mo-don-khi-mat-mang',()=>s.go('/orders',1500));
    await s.context.close();
  },
  async loi(){
    const one=async(name,on,route,o={})=>{const s=await R.open({device,out:out('loi'),build:'http'});const st=mk(s,'loi');on(s.api);await st(name,async()=>{await s.go(route,1500);if(o.then)await o.then(s)},{scroll:o.scroll??0});await s.context.close()};
    const cfg=(f)=>(api)=>api.on((c)=>c.route==='/config',(c,d)=>{const j=JSON.parse(JSON.stringify(d(c).json));f(j.data);return {json:j}});
    const fail=(test,code,status=500,extra)=>(api)=>api.on(test,()=>({status,json:api.failure(code,'x',null,extra)}));
    await one('bao-tri',cfg(d=>{d.maintenance={enabled:true,message:'Hệ thống bảo trì đến 14:00 hôm nay để nâng cấp kho hàng.'}}),'/home');
    await one('bao-tri-gio',cfg(d=>{d.maintenance={enabled:true,message:null}}),'/cart');
    await one('can-cap-nhat',cfg(d=>{d.min_supported_app_version='9.9.9'}),'/home');
    await one('trang-chu-500',fail(c=>c.route==='/home','INTERNAL_ERROR'),'/home');
    await one('trang-chu-429',fail(c=>c.route==='/home','RATE_LIMITED',429,{retry_after_seconds:30}),'/home');
    await one('danh-muc-500',fail(c=>c.route==='/categories','INTERNAL_ERROR'),'/categories');
    await one('danh-sach-500',fail(c=>c.route==='/products','INTERNAL_ERROR'),'/products');
    await one('danh-sach-429',fail(c=>c.route==='/products','RATE_LIMITED',429,{retry_after_seconds:30}),'/products');
    await one('tim-500',fail(c=>c.route==='/products','INTERNAL_ERROR'),'/search?q=khoan');
    await one('chi-tiet-500',fail(c=>/^\/products\/[^/]+$/.test(c.route),'INTERNAL_ERROR'),'/products/khoan-bua-dung-pin-khong-choi-than-dczc02-26-emfkh2kz-dczc02-26');
    await one('chi-tiet-404',()=>{},'/products/khong-co');
    await one('danh-sach-rong',(api)=>api.on(c=>c.route==='/products',(c,d)=>({json:{...d(c).json,data:{...d(c).json.data,items:[],page_info:{limit:20,has_more:false,next_cursor:null}}}})),'/products');
    await one('tai-them-loi',(api)=>{api.on(c=>c.route==='/products'&&c.query.has('cursor'),()=>({status:500,json:api.failure('INTERNAL_ERROR')}))},'/products',{then:async(s)=>{for(let i=0;i<4;i++){await bottom(s);const b=s.page.locator('.catalogue-list-footer .order-button');if(await b.count())await b.click();await s.page.waitForTimeout(600)}await bottom(s)}});
    await one('nhan-hang-500',fail(c=>c.route==='/fulfillment-options','INTERNAL_ERROR'),'/products',{then:async(s)=>{await s.page.locator('.order-add-button:not(.order-add-button--preorder)').first().click();await s.page.waitForTimeout(400);await s.go('/cart',1500)}});
    await one('danh-sach-that',()=>{},'/products',{scroll:3});
    await one('chi-tiet-that',()=>{},'/products/khoan-bua-dung-pin-khong-choi-than-dczc02-26-emfkh2kz-dczc02-26',{scroll:6});
    await one('loc-that',()=>{},'/products',{then:async(s)=>{await s.page.locator('.filter-button').first().click()}});
    await one('loc-loi-danh-muc',fail(c=>c.route==='/categories'||c.route==='/facets','INTERNAL_ERROR'),'/products',{then:async(s)=>{await s.page.locator('.filter-button').first().click()}});
    await one('quy-cach',(api)=>api.on(c=>/^\/products\/khoan-bua[^/]*$/.test(c.route),(c,d)=>{const j=JSON.parse(JSON.stringify(d(c).json));const v=(j.data.variants&&j.data.variants[0])||{};j.data.variants=['Thân máy (không pin)','Kèm 1 pin 4.0Ah và sạc','Kèm 2 pin 4.0Ah, sạc nhanh, hộp nhựa'].map((name,i)=>({...v,id:`00000000-0000-4000-9200-00000000000${i}`,sku_id:`00000000-0000-4000-9200-00000000000${i}`,variant_id:`00000000-0000-4000-9200-00000000000${i}`,name,variant_name:name,code:`DCZC02-26-${i+1}`,primary_code:`DCZC02-26-${i+1}`,availability:i===2?'PREORDER':'IN_STOCK',price:2490000+i*900000}));return {json:j}}),'/products/khoan-bua-dung-pin-khong-choi-than-dczc02-26-emfkh2kz-dczc02-26',{scroll:3});
    await one('khong-anh-ten-dai',(api)=>api.on(c=>/^\/products\/khoan-bua[^/]*$/.test(c.route),(c,d)=>{const j=JSON.parse(JSON.stringify(d(c).json));j.data.images=[];j.data.name='Máy khoan búa dùng pin không chổi than động cơ công suất lớn kèm hai pin 5.0Ah sạc nhanh và hộp nhựa chống va đập '.repeat(2).trim()+' - DCZC02-26';return {json:j}}),'/products/khoan-bua-dung-pin-khong-choi-than-dczc02-26-emfkh2kz-dczc02-26',{scroll:2});
  },
  async donloi(){
    const cases=[['thieu-truong',{status:422,code:'VALIDATION_FAILED',errors:{phone:['Số điện thoại không hợp lệ.']}}],['het-hang',{status:422,code:'PRODUCT_NOT_AVAILABLE',errors:{'items.0.product_id':['Sản phẩm vừa hết hàng.']}}],['ngay-nhan',{status:422,code:'VALIDATION_FAILED',errors:{requested_date:['Ngày nhận này đã kín lịch, chọn ngày khác.']}}],['dong-y',{status:422,code:'CONSENT_REQUIRED'}],['doi-noi-dung',{status:409,code:'IDEMPOTENCY_CONFLICT'}],['tam-dung',{status:503,code:'FEATURE_DISABLED'}],['qua-nhanh',{status:429,code:'RATE_LIMITED',meta:{retry_after_seconds:40}}],['mat-mang',{abort:true}],['loi-500',{status:500,code:'INTERNAL_ERROR'}]];
    for(const [name,r] of cases){const s=await R.open({device,out:out('donloi'),build:'http'});const st=mk(s,'donloi');
      s.api.on((c)=>c.method==='POST'&&c.route==='/orders',()=>r.abort?{abort:true}:{status:r.status,json:s.api.failure(r.code,'x',r.errors??null,r.meta??{})});
      await st(name,async()=>{await s.go('/products',900);await s.page.locator('.order-add-button:not(.order-add-button--preorder)').first().click();await s.page.waitForTimeout(400);await flows.openCheckout(s);await flows.fillRecipient(s,{method:'PICKUP'});await flows.saveSheet(s.page).catch(()=>{});await flows.placeOrder(s,{expectSuccess:false}).catch(()=>{})},{wait:1500});
      if(['mat-mang','het-hang','tam-dung'].includes(name))await st(name+'-cuoi',()=>bottom(s),{wait:500});
      await s.context.close()}
    const s=await R.open({device,out:out('donloi'),build:'http'});const st=mk(s,'donloi');s.api.on((c)=>c.method==='POST'&&/quote/.test(c.route),()=>({abort:true}));
    await st('yeu-cau-mat-mang',async()=>{await s.go('/products/khoan-bua-dung-pin-khong-choi-than-dczc02-26-emfkh2kz-dczc02-26/quote',1400);await s.page.locator('.action-bar .order-button').click({timeout:2500}).catch(()=>{});await s.page.waitForSelector('#quote-full_name');await s.page.fill('#quote-full_name','Nguyễn Văn An');await s.page.fill('#quote-phone','0901234567');await s.page.locator('.lead-form button[type="submit"]').click()},{wait:1600});
    await st('yeu-cau-mat-mang-cuoi',()=>bottom(s),{wait:400});await s.context.close();
  },
  async trangthai(){
    const s=await R.open({device,out:out('trangthai'),seed:'full'});const st=mk(s,'trangthai');await s.go('/home',700);
    for(const [code,ways] of [['PV-000001','giao'],['PV-000002','cua-hang']])for(const [name,min] of [['moi',0],['da-xac-nhan',3],['dang-soan',6],['dang-giao',12],['xong',25]]){
      await st(`${ways}-${name}`,async()=>{await s.page.evaluate(([c,m])=>{const k='hn-dev-mock-commerce-v1',d=JSON.parse(localStorage.getItem(k));const o=d.orders.find(x=>x.accepted.code===c);const at=new Date(Date.now()-m*60000).toISOString();o.accepted.created_at=at;localStorage.setItem(k,JSON.stringify(d));const h=JSON.parse(localStorage.getItem('hn-order-history-v1'));h.entries.filter(e=>e.code===c).forEach(e=>{e.created_at=at});localStorage.setItem('hn-order-history-v1',JSON.stringify(h))},[code,min]);await flows.openOrder(s,code)},{wait:1000,scroll:name==='dang-giao'||name==='xong'?3:0});
      if(name==='xong'||name==='dang-soan')await st(`${ways}-${name}-danh-sach`,()=>s.go('/orders',1100));}
    await s.context.close();
  },
  async gio(){
    const s=await R.open({device,out:out('gio'),seed:'cart'});const st=mk(s,'gio');await s.go('/home',800);
    const edit=(fn)=>s.page.evaluate(`(()=>{const k='hn-order-cart-v1';const c=JSON.parse(localStorage.getItem(k));(${fn})(c);localStorage.setItem(k,JSON.stringify(c))})()`);
    await st('gia-vua-doi',async()=>{await edit('c=>{c.lines[0].unitPrice=990000;c.lines[0].basePrice=990000;c.lines[0].product.price=990000}');await s.go('/cart',1600)},{scroll:3});
    await st('het-hang',async()=>{await edit("c=>{const l=c.lines[1]??c.lines[0];l.product.product_id='00000000-0000-4000-8000-00000000ffff';l.key=l.product.product_id;l.skuId=l.product.product_id;l.sku_id=l.product.product_id}");await s.go('/cart',1600)},{scroll:3});
    await st('het-hang-bam-dat',async()=>{await top(s);await s.page.evaluate(()=>[...document.querySelectorAll('.order-place')].find(b=>b.offsetParent)?.click())},{wait:900});
    await s.context.close();
    const v=await R.open({device,out:out('gio')});const sv=mk(v,'gio');
    await sv('chua-co-gia',async()=>{await v.go(D.noprice,900);await v.page.locator('.order-sticky-buy__add, .detail-template__conversion .order-button').first().click();await v.page.waitForTimeout(500);await v.go('/cart',1400)},{scroll:2});
    await sv('mot-mon-ma-giam',async()=>{await flows.addBySlug(v,'dev-preview-dcpl2045',2);await v.go('/cart',1200);await flows.applyVoucher(v.page,'HOANAM5').catch(()=>{})},{wait:900,scroll:2});
    await sv('tam-ma-dang-dung',async()=>{await top(v);await v.page.locator('.voucher-row').first().click()},{wait:1300});
    await sv('ma-sai',async()=>{await v.page.locator('.voucher-sheet input').fill('SAIMA');await v.page.locator('.voucher-sheet form button, .voucher-sheet .voucher-form button').first().click()},{wait:1300});
    await v.context.close();
  },
  async khac(){
    const s=await R.open({device,out:out('khac')});const st=mk(s,'khac');
    await st('trang-anh',()=>s.go(D.drill+'/gallery',1300),{scroll:2});
    await st('luu-san-pham',async()=>{await s.go(D.drill,1000);await s.page.locator('.pd-tool').nth(0).click()},{wait:500});
    await st('them-gio-chi-tiet',()=>s.page.locator('.order-sticky-buy__add').click(),{wait:500});
    await st('them-so-sanh',()=>s.page.locator('.pd-tool').nth(1).click(),{wait:500});
    await st('so-sanh-khac-loai',async()=>{await s.go(D.tier,1000);await s.page.locator('.pd-tool').nth(1).click()},{wait:600});
    await st('mua-ngay',async()=>{await s.page.locator('.pd-buy .order-button').first().click()},{wait:1400});
    await st('danh-sach-thong-bao',async()=>{await s.go('/products',900);await s.page.locator('.product-card__save').first().click()},{wait:500});
    await st('sao-chep-ma',async()=>{await s.go(D.drill+'/quote',1100);await s.page.locator('.action-bar .order-button').click({timeout:2500}).catch(()=>{});await s.page.waitForSelector('#quote-full_name');await s.page.fill('#quote-full_name','Nguyễn Văn An');await s.page.fill('#quote-phone','0901234567');await s.page.locator('.lead-form button[type="submit"]').click();await s.page.waitForSelector('.copy-code');await s.page.locator('.copy-code button').click()},{wait:500});
    await st('trong-app-404',()=>s.go('/khong-co-trang',900));
    await s.context.close();
    for(const [n,code] of [['tu-choi-quyen',-201],['khong-ho-tro',-1404],['het-gio',-1408]]){const q=await R.open({device,out:out('khac'),initScript:`window.__quet=${code};`});const sq=mk(q,'khac');
      await sq('quet-'+n,async()=>{await q.go('/home',1000);const b=q.page.locator('[aria-label="Quét mã trên hộp máy"]').first();if(await b.count())await b.click();else throw new Error('không có nút quét')},{wait:900});await q.context.close()}
  },
  async banphim(){
    const d=typeof device==='string'?R.DEV[device]:device;const kb=Math.round(d.height*.42);
    const s=await R.open({device,out:out('banphim'),seed:'cart'});const st=mk(s,'banphim');const p=s.page;
    const openKb=async(sel)=>{await p.locator(sel).first().click();await p.setViewportSize({width:d.width,height:d.height-kb});await p.waitForTimeout(500)};const closeKb=()=>p.setViewportSize({width:d.width,height:d.height});
    await st('tim',async()=>{await s.go('/search',900);await openKb('.stage-search--input input')});await closeKb();
    await st('tim-go',async()=>{await p.locator('.stage-search--input input').fill('khoan');await openKb('.stage-search--input input')},{wait:1100});await closeKb();
    await st('nguoi-nhan',async()=>{await s.go('/cart',1100);await p.locator('.order-row--recipient').click();await p.waitForTimeout(800);await p.locator('[aria-label="Sửa người nhận"]').click();await p.waitForTimeout(300);await openKb('#order-phone')});await closeKb();
    await st('dia-chi',async()=>{await flows.pick(p,'input[name="fulfillment_method"][value="DELIVERY"]');await p.waitForTimeout(500);await openKb('#order-address')});await closeKb();
    await st('tim-tinh',async()=>{await p.click('button#order-province_code');await p.waitForTimeout(700);await openKb('.sheet-search input');await p.locator('.sheet-search input').fill('ho chi')});await closeKb();
    await st('ghi-chu',async()=>{await s.go('/cart',1100);await p.locator('.order-row--time').click();await p.waitForTimeout(800);await openKb('#order-note')});await closeKb();
    await st('ma-giam',async()=>{await s.go('/cart',1100);await p.locator('.voucher-row').first().click();await p.waitForTimeout(1100);await openKb('.voucher-sheet input')});await closeKb();
    await st('so-luong-gio',async()=>{await s.go('/cart',1100);await openKb('.cart-line .order-quantity input')});await closeKb();
    await st('so-luong-chi-tiet',async()=>{await s.go(D.drill,1100);await openKb('.order-sticky-buy .order-quantity input')});await closeKb();
    await st('yeu-cau',async()=>{await s.go('/quote?source=contact',1100);await openKb('#quote-note')});await closeKb();
    await st('tra-cuu',async()=>{await s.go('/orders',1100);await openKb('#lookup-phone')});await closeKb();
    await s.context.close();
  },
  async ngoaigio(){
    for(const [n,iso] of [['toi','2026-12-23T14:30:00Z'],['chu-nhat','2026-12-27T03:00:00Z'],['sang-som','2026-12-23T23:10:00Z']]){const s=await R.open({device,out:out('ngoaigio'),initScript:clock(iso)});const st=mk(s,'ngoaigio');await st(n,()=>s.go('/contact',1300),{scroll:3});await s.context.close()}
  },
};
(async()=>{for(const g of which==='all'?Object.keys(G):which.split(','))await G[g]();await R.close();console.log(device,which,'xong')})().catch(async e=>{console.error(e.message.split('\n')[0]);await R.close();process.exit(1)});
