/* node scenes.cjs <device> <group,group|all> <outDir>
 * Chụp mọi màn và mọi trạng thái. Mỗi nhóm một phiên trình duyệt riêng; một cảnh hỏng không làm dừng nhóm. */
const path=require('path');const R=require('./rv.cjs');const {flows}=R;
const [device='phone',which='all',root=path.join(R.TMP,'atlas')]=process.argv.slice(2);
const out=(g)=>path.join(root,device,g);
const SLUG={drill:'dev-preview-dcpl2045',grinder:'dev-preview-dczc02-26',pre:'dev-preview-dcmy125',disc:'dev-preview-ddf07-100'};
const log=(...a)=>console.log(device,...a);
const mk=(s,g)=>{let n=0;s.page.setDefaultTimeout(7000);return async(name,fn,{shot=true,scroll=0,wait=450}={})=>{n+=1;const id=`${String(n).padStart(2,'0')}-${name}`;try{if(fn)await fn();if(wait)await s.page.waitForTimeout(wait);if(scroll)await s.shots(id,scroll);else if(shot)await s.shot(id)}catch(e){log(g,id,'HỎNG:',String(e.message).split('\n')[0]);try{await s.shot(id+'-HONG')}catch{}}}};
const top=(s)=>s.page.evaluate(()=>{const e=[...document.querySelectorAll('.hn-page')].pop();if(e)e.scrollTop=0});
const toEl=(s,sel,off=120)=>s.page.evaluate(([q,o])=>{const e=document.querySelector(q);const p=[...document.querySelectorAll('.hn-page')].pop();if(!e)throw new Error('không thấy '+q);p.scrollTop+=e.getBoundingClientRect().top-o},[sel,off]);
const vis=(s,sel)=>s.page.locator(sel+':visible').first();

const clock=(iso)=>`(()=>{const D=Date;const t=D.parse('${iso}');const b=D.now();class F extends D{constructor(...a){if(a.length)super(...a);else super(t+(D.now()-b))}static now(){return t+(D.now()-b)}}window.Date=F})();`;
const G={
  async home(){
    let s=await R.open({device,out:out('home')});let st=mk(s,'home');
    await st('moi-lan-dau',()=>s.go('/home',1600),{scroll:9});
    await st('banner-trang-2',async()=>{await top(s);await s.page.waitForTimeout(700);const b=await vis(s,'.hero-stage, .hn-hero, .home-stage').boundingBox().catch(()=>null);await s.page.locator('.carousel__dots button').nth(1).click({timeout:3000})},{wait:1200});
    await s.context.close();
    s=await R.open({device,out:out('home'),seed:'cart'});st=mk(s,'home');
    await st('co-gio',()=>s.go('/home',1600),{scroll:3});
    await s.context.close();
    s=await R.open({device,out:out('home'),seed:'full'});st=mk(s,'home');
    await st('khach-quen',()=>s.go('/home',1800),{scroll:9});
    await s.context.close();
  },
  async cat(){
    const s=await R.open({device,out:out('cat'),seed:'cart'});const st=mk(s,'cat');
    await st('mac-dinh',()=>s.go('/categories',1500),{scroll:4});
    await st('nhom-2',async()=>{await top(s);await s.page.locator('.segmented-tabs button').nth(1).click()},{wait:1200});
    await st('nhom-3',()=>s.page.locator('.segmented-tabs button').nth(2).click(),{wait:1200});
    await st('danh-muc-3',async()=>{await s.page.locator('.segmented-tabs button').nth(0).click();await s.page.waitForTimeout(900);await s.page.locator('.category-thumbs button').nth(3).click()},{wait:1300});
    await st('menu-mo',async()=>{await top(s);await s.page.locator('button[aria-label="Mở menu"]').first().click()},{wait:900});
    await s.context.close();
  },
  async list(){
    const s=await R.open({device,out:out('list'),seed:'cart'});const st=mk(s,'list');
    await st('tat-ca',()=>s.go('/products',1500),{scroll:6});
    await st('dat-truoc',async()=>{await top(s);await s.page.waitForTimeout(400);await s.page.getByRole('button',{name:/Đặt trước/}).first().click()},{wait:1300});
    await st('tam-loc',async()=>{await s.go('/products',900);await s.page.locator('.filter-button').first().click()},{wait:900});
    await st('tam-loc-cuoi',()=>s.page.evaluate(()=>{document.querySelector('.hn-sheet__body').scrollTop=9999}));
    await st('tam-loc-chon',async()=>{await s.page.locator('.filter-sheet label').filter({hasText:'Đặt trước'}).click()},{wait:700});
    await st('loc-dat-truoc',()=>s.page.locator('.filter-sheet__apply').click(),{wait:1400});
    await st('danh-muc',()=>s.go('/products?domain=POWER_TOOLS',1300),{});
    await st('ban-chay',()=>s.go('/products?sort=best_selling',1300),{});
    await st('khong-co-ket-qua',()=>s.go('/products?category=khong-co',1300),{});
    await st('danh-muc-trong',()=>s.go('/products?domain=POWER_TOOLS&category=CLAMPING_TOOLS',1300),{});
    await s.context.close();
  },
  async search(){
    const s=await R.open({device,out:out('search'),seed:'cart'});const st=mk(s,'search');
    const box='.stage-search--input input, input[type="search"]';
    await st('chua-go',()=>s.go('/search',1200));
    await st('dang-go',async()=>{await s.page.locator(box).first().fill('khoan')},{wait:1400});
    await st('ket-qua',async()=>{await s.page.locator(box).first().press('Enter')},{wait:1300,scroll:3});
    await st('khong-thay',async()=>{await top(s);await s.page.locator(box).first().fill('zzzz máy bay phản lực');await s.page.locator(box).first().press('Enter')},{wait:1400,scroll:2});
    await st('quay-lai-co-lich-su',()=>s.go('/search',1200));
    await st('tu-khoa-dai',async()=>{await s.page.locator(box).first().fill('máy khoan bê tông dùng pin công suất lớn cho thợ chuyên nghiệp hai pin 20V');},{wait:1400});
    await s.context.close();
  },
  async detail(){
    const s=await R.open({device,out:out('detail')});const st=mk(s,'detail');
    await st('con-hang',()=>s.go('/products/'+SLUG.drill,1500),{scroll:9});
    await st('them-vao-gio',async()=>{await top(s);await s.page.waitForTimeout(400);await s.page.locator('.order-sticky-buy__add').click()},{wait:900});
    await st('sau-khi-them',null,{wait:3800});
    await st('khoi-mua',()=>toEl(s,'.order-detail-purchase'));
    await st('so-luong-40',async()=>{const i=s.page.locator('.order-sticky-buy .order-quantity input').first();await i.fill('40');await i.press('Enter')},{wait:900});
    await st('anh-lon',async()=>{await top(s);await s.page.waitForTimeout(300);await s.page.locator('.pd-zoom').click()},{wait:900});
    await st('anh-lon-phong-to',()=>s.page.locator('button[aria-label="Phóng to"]').click({clickCount:3}));
    await st('luu-va-so-sanh',async()=>{await s.page.keyboard.press('Escape');await s.page.waitForTimeout(400);await s.page.locator('.pd-tool').nth(0).click();await s.page.waitForTimeout(300);await s.page.locator('.pd-tool').nth(1).click()},{wait:700});
    await st('dat-truoc',()=>s.go('/products/'+SLUG.pre,1500),{scroll:6});
    await st('phu-kien',()=>s.go('/products/'+SLUG.disc,1500),{scroll:4});
    await st('gia-si',()=>s.go('/products/dev-preview-d020501',1500),{scroll:3});
    await st('gia-si-muc-2',async()=>{await top(s);await s.page.waitForTimeout(300);await s.page.locator('.order-tiers .buy-hint button').click()},{wait:900});
    await st('chua-co-gia',()=>s.go('/products/dev-preview-d211508',1500),{scroll:2});
    await st('khong-ton-tai',()=>s.go('/products/khong-co-san-pham-nay',1500));
    await s.context.close();
  },
  async quote(){
    const s=await R.open({device,out:out('quote'),initScript:'window.__noZalo=1;'});const st=mk(s,'quote');
    await st('dat-truoc-mo',async()=>{await s.go('/products/'+SLUG.pre,900);await s.page.locator('.detail-template__request').click()},{wait:1500,scroll:3});
    await st('dat-truoc-loi',async()=>{await top(s);await s.page.fill('#quote-full_name','');await s.page.fill('#quote-phone','12');await s.page.locator('.lead-form button[type="submit"]').click()},{wait:900});
    await st('cach-dung-thong-tin',async()=>{await s.page.locator('.quote-privacy').click()},{wait:700});
    await st('dat-truoc-xong',async()=>{await s.page.getByRole('button',{name:'Đã hiểu'}).click();await s.page.waitForTimeout(500);await s.page.fill('#quote-full_name','Nguyễn Văn An');await s.page.fill('#quote-phone','0901234567');await s.page.locator('.lead-form button[type="submit"]').click();await s.page.waitForSelector('.lead-success',{timeout:9000})},{wait:1500,scroll:2});
    await st('yeu-cau-da-gui',()=>s.page.getByRole('button',{name:'Xem yêu cầu đã gửi'}).click(),{wait:1200,scroll:2});
    await st('tu-van',()=>s.go('/quote?source=contact',1500),{scroll:3});
    await st('tu-van-loi',async()=>{await top(s);await s.page.fill('#quote-full_name','');await s.page.fill('#quote-phone','');await s.page.locator('.lead-form button[type="submit"]').click()},{wait:900,scroll:2});
    await st('bao-gia-si',()=>s.go('/quote?source=contact&topic=bulk',1500),{scroll:2});
    await st('chon-san-pham',()=>s.go('/selection',1400),{scroll:4});
    await st('chon-da-chon',async()=>{await top(s);await s.page.waitForTimeout(300);await s.page.locator('.pick-row').nth(0).click();await s.page.locator('.pick-row').nth(2).click()},{wait:700});
    await st('chon-khong-thay',async()=>{await top(s);await s.page.locator('.stage-search--input input').fill('zzzz')},{wait:1300,scroll:2});
    await st('chon-da-luu-trong',async()=>{await top(s);await s.page.locator('.stage-search--input input').fill('');await s.page.locator('.chip-links--toggle button').nth(1).click()},{wait:1100});
    await st('tu-van-co-hang',async()=>{await s.page.locator('.chip-links--toggle button').nth(0).click();await s.page.waitForTimeout(700);await s.page.locator('.action-bar .order-button').click()},{wait:1400,scroll:3});
    await st('tu-van-xong',async()=>{await s.page.fill('#quote-full_name','Nguyễn Văn An');await s.page.fill('#quote-phone','0901234567');await s.page.locator('.lead-form button[type="submit"]').click();await s.page.waitForSelector('.lead-success',{timeout:9000})},{wait:1400});
    await s.context.close();
  },
  async cart(){
    let s=await R.open({device,out:out('cart')});let st=mk(s,'cart');
    await st('trong',()=>s.go('/cart',1400),{scroll:2});
    await s.context.close();
    s=await R.open({device,out:out('cart'),seed:'cart'});st=mk(s,'cart');
    await st('co-hang',()=>s.go('/cart',1700),{scroll:6});
    await st('xoa-1-dong',async()=>{await top(s);await s.page.waitForTimeout(400);await s.page.locator('.cart-line__remove').first().click()},{wait:900});
    await st('hoan-tac',()=>s.page.getByText('Hoàn tác').click(),{wait:900});
    await st('dat-khi-thieu',async()=>{await s.page.getByRole('button',{name:/^(Đặt hàng|Điền thông tin nhận hàng)/}).last().click()},{wait:1300});
    await st('nguoi-nhan-mo',async()=>{if(!await s.page.locator('.order-form-sheet').count())await s.page.locator('.order-row--recipient').click()},{wait:1300});
    await st('nguoi-nhan-xoa-trong-loi',async()=>{if(!await s.page.locator('#order-full_name').count())await s.page.locator('.recipient-card [aria-label="Sửa người nhận"]').click();await s.page.waitForTimeout(400);await s.page.fill('#order-full_name','');await s.page.fill('#order-phone','12');await s.page.locator('.order-form-sheet .hn-sheet__foot .order-button').click()},{wait:900});
    await st('giao-tan-noi',async()=>{await flows.pick(s.page,'input[name="fulfillment_method"][value="DELIVERY"]')},{wait:900});
    await st('giao-cuon-cuoi',()=>s.page.evaluate(()=>{document.querySelectorAll('.order-form-sheet *').forEach(e=>{if(e.scrollHeight>e.clientHeight+8&&/auto|scroll/.test(getComputedStyle(e).overflowY))e.scrollTop=9999})}));
    await st('giao-loi',()=>s.page.locator('.order-form-sheet .hn-sheet__foot .order-button').click(),{wait:900});
    await st('chon-tinh',()=>s.page.click('button#order-province_code'),{wait:1000});
    await st('tinh-tim',()=>s.page.locator('.sheet-search input').fill('ho chi'),{wait:600});
    await st('tinh-khong-thay',()=>s.page.locator('.sheet-search input').fill('zzz'),{wait:600});
    await st('chon-phuong',async()=>{await s.page.locator('.sheet-search input').fill('');await s.page.waitForTimeout(300);await s.page.locator('.location-sheet__list button').nth(1).click();await s.page.waitForTimeout(700);await s.page.click('button#order-ward_name')},{wait:1000});
    await st('giao-du',async()=>{await s.page.locator('.location-sheet__list button').nth(2).click();await s.page.waitForTimeout(500);await s.page.fill('#order-address','12 Lê Lợi');await s.page.fill('#order-full_name','Nguyễn Văn An');await s.page.fill('#order-phone','0901234567')},{wait:700});
    await st('cua-hang',()=>flows.pick(s.page,'input[name="fulfillment_method"][value="PICKUP"]'),{wait:1200});
    await st('cua-hang-cuoi',()=>s.page.evaluate(()=>{document.querySelectorAll('.order-form-sheet *').forEach(e=>{if(e.scrollHeight>e.clientHeight+8&&/auto|scroll/.test(getComputedStyle(e).overflowY))e.scrollTop=9999})}));
    await st('da-luu-nguoi-nhan',async()=>{await flows.pick(s.page,'input[name="fulfillment_method"][value="DELIVERY"]');await s.page.waitForTimeout(400);await s.page.locator('.order-form-sheet .hn-sheet__foot .order-button').click()},{wait:1200});
    await st('mo-lai-the-nguoi-nhan',()=>s.page.locator('.order-row--recipient').click(),{wait:1200});
    await st('thoi-gian',async()=>{await flows.saveSheet(s.page);await s.page.locator('.order-row--time').click()},{wait:1200});
    await st('thoi-gian-ghi-chu',async()=>{await s.page.fill('#order-note','Gọi trước khi giao 30 phút, nhà trong hẻm nhỏ xe tải không vào được.')},{wait:500});
    await st('ma-giam-gia',async()=>{await flows.saveSheet(s.page);await s.page.locator('.voucher-row').first().click()},{wait:1500});
    await st('ma-sai',async()=>{await s.page.waitForTimeout(400);await s.page.fill('input[aria-label="Nhập mã giảm giá"]','KHONGCO');await s.page.locator('.voucher-sheet__form button[type="submit"]').click()},{wait:1000});
    await st('da-ap-ma',async()=>{await s.page.locator('.voucher-ticket[role="radio"]').first().click();await s.page.waitForTimeout(300);await s.page.locator('.voucher-sheet__apply').click()},{wait:1300,scroll:5});
    await st('chua-dong-y',async()=>{await s.page.getByRole('button',{name:/^Đặt hàng/}).last().click()},{wait:1200});
    await st('dat-xong',async()=>{await s.page.locator('.order-acknowledge input').check();await s.page.waitForTimeout(400);await s.page.getByRole('button',{name:/^Đặt hàng/}).last().click();await s.page.waitForSelector('.order-success__meta',{timeout:12000})},{wait:2600,scroll:4});
    await st('xem-don',async()=>{await top(s);await s.page.getByRole('button',{name:'Xem lại đơn hàng'}).click()},{wait:1500});
    await s.context.close();
  },
  async orders(){
    let s=await R.open({device,out:out('orders')});let st=mk(s,'orders');
    await st('trong',()=>s.go('/orders',1300),{scroll:2});
    await st('tra-cuu-loi',async()=>{await top(s);const b=s.page.getByRole('button',{name:/Tra cứu/}).last();await b.click()},{wait:900});
    await st('tra-cuu-khong-thay',async()=>{await s.page.fill('#lookup-code','PV-123456');await s.page.fill('#lookup-phone','0901234567');await s.page.getByRole('button',{name:/Tra cứu/}).last().click()},{wait:1500});
    await s.context.close();
    s=await R.open({device,out:out('orders'),seed:'full'});st=mk(s,'orders');
    await st('danh-sach',()=>s.go('/orders',1500),{scroll:3});
    for(const i of [1])await st('tab-'+(i+1),async()=>{await top(s);await s.page.locator('.chip-links [role=tab]').nth(i).click()},{wait:800});
    await st('hoi-lai-sdt',()=>s.go('/orders/PV-000001',1300));
    await st('chi-tiet-giao',()=>flows.openOrder(s,'PV-000001'),{wait:1200,scroll:4});
    await st('chi-tiet-cua-hang',()=>flows.openOrder(s,'PV-000002'),{wait:1200,scroll:4});
    await st('khong-co-don',()=>s.go('/orders/PV-999999',1300));
    await s.context.close();
  },
  async cancel(){
    const s=await R.open({device,out:out('orders'),seed:'full',initScript:clock('2026-12-25T00:37:30Z')});const st=mk(s,'orders');
    await st('huy-chi-tiet-moi',()=>flows.openOrder(s,'PV-000002'),{wait:1200,scroll:4});
    await st('huy-hop',async()=>{await s.page.getByRole('button',{name:/Hủy đơn/}).first().click()},{wait:900});
    await st('huy-ly-do-khac',async()=>{await s.page.locator('.cancel-sheet .choice-list label').last().click()},{wait:600});
    await st('huy-xong',async()=>{await s.page.locator('.cancel-sheet .choice-list label').first().click();await s.page.locator('.cancel-sheet .order-button--danger').click()},{wait:1700,scroll:3});
    await st('huy-danh-sach',async()=>{await s.go('/orders',1300);await s.page.locator('.chip-links [role=tab]').nth(1).click()},{wait:900});
    await s.context.close();
  },
  async misc(){
    let s=await R.open({device,out:out('misc')});let st=mk(s,'misc');
    await st('so-sanh-trong',()=>s.go('/compare',1400),{scroll:2});
    await st('da-xem-trong',()=>s.go('/recent',1200));
    await st('da-luu-trong',()=>s.go('/saved',1200));
    await st('yeu-cau-trong',()=>s.go('/requests',1200));
    await st('khong-tim-thay-trang',()=>s.go('/duong-dan-la',1200));
    await st('trang-thai',()=>s.go('/system',1200),{scroll:2});
    await st('huong-dan',()=>s.go('/help',1200),{scroll:3});
    await s.context.close();
    s=await R.open({device,out:out('misc'),seed:'full'});st=mk(s,'misc');
    await st('so-sanh-1',async()=>{await s.go('/compare',1400);await s.page.locator('.pick-row').first().click()},{wait:1300,scroll:2});
    await st('so-sanh-them',async()=>{await top(s);await s.page.waitForTimeout(300);await s.page.locator('.versus__add').click()},{wait:1000});
    await st('so-sanh-2',async()=>{await s.page.locator('.hn-sheet .pick-row').first().click()},{wait:1600,scroll:5});
    await st('so-sanh-3',async()=>{await top(s);await s.page.waitForTimeout(300);await s.page.locator('.versus__add').click();await s.page.waitForTimeout(700);await s.page.locator('.hn-sheet .pick-row').first().click()},{wait:1600,scroll:3});
    await st('so-sanh-tu-the',async()=>{await s.go('/products/'+SLUG.drill,900);await s.page.locator('.pd-tool').nth(1).click()},{wait:900});
    await st('da-xem',()=>s.go('/recent',1500),{scroll:3});
    await st('xoa-lich-su',async()=>{await top(s);await s.page.locator('.library-head .stage-link').click()},{wait:700});
    await st('da-luu',()=>s.go('/saved',1500),{scroll:3});
    await s.context.close();
  },
  async support(){
    let s=await R.open({device,out:out('support'),seed:'full',initScript:clock('2026-12-24T02:30:00Z')});let st=mk(s,'support');
    await st('trong-gio',()=>s.go('/contact',1500),{scroll:5});
    await st('tinh-huong-2',async()=>{await top(s);await s.page.locator('.carousel__dots button').nth(1).click()},{wait:1200});
    await st('mo-cau-hoi',async()=>{await toEl(s,'.support-faq',110);await s.page.locator('.support-faq summary').nth(1).click()},{wait:900});
    await st('ngay-khac',async()=>{await toEl(s,'.support-hours',110);await s.page.locator('.support-hours__week button').nth(3).click()},{wait:900});
    await s.context.close();
    s=await R.open({device,out:out('support'),initScript:clock('2026-12-24T14:30:00Z')});st=mk(s,'support');
    await st('ngoai-gio',()=>s.go('/contact',1500),{scroll:4});
    await s.context.close();
  },
  async loading(){
    for(const [n,r] of [['home','/home'],['danh-muc','/categories'],['danh-sach','/products'],['chi-tiet','/products/'+SLUG.drill],['tim','/search?q=khoan'],['don-hang','/orders'],['da-luu','/saved'],['so-sanh','/compare'],['ho-tro','/contact'],['chon','/selection']]){
      const s=await R.open({device,out:out('loading'),slow:true,seed:'full'});
      try{await s.page.goto(s.url(r),{waitUntil:'domcontentloaded'});await s.page.waitForTimeout(1400);await s.shot(n+'-1s');await s.page.waitForTimeout(2600);await s.shot(n+'-4s')}catch(e){log('loading',n,'HỎNG',e.message.split('\n')[0])}
      await s.context.close();
    }
  },
};
(async()=>{const names=which==='all'?Object.keys(G):which.split(',');for(const g of names){const t=Date.now();try{await G[g]()}catch(e){log(g,'NHÓM HỎNG',String(e.stack).slice(0,400))}log(g,'xong',Math.round((Date.now()-t)/1000)+'s')}await R.close()})();
