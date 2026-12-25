// Giỏ và đặt hàng trên máy chủ giả (bản nd-http, cổng 4323). node gio.cjs <phone|tiny|big|tab|tabL> [cảnh…]
const {openHttp,run,R,SP}=require('../lib/chi-tiet.cjs');const F=R.flows;
const May={phone:{width:384,height:785,zoom:1.15},tiny:{width:320,height:568,zoom:1.3},big:{width:384,height:785,zoom:1.5},tab:{width:820,height:1180,zoom:1},tabL:{width:1280,height:748,zoom:1}};
const dev=process.argv[2]||'phone',chi=process.argv.slice(3);const O=R.TMP+'/gio';
const J=(k,v)=>console.log(dev,k,JSON.stringify(v));
const canh=async(ten,o,f)=>{if(chi.length&&!chi.includes(ten))return;const s=await openHttp({device:May[dev],port:4323});const p=s.page;p.setDefaultTimeout(7000);const {api}=s;
  const E=api.envelope,X=api.failure;const opt=JSON.parse(JSON.stringify(api.fixtures.options));Object.assign(opt.data,o.options||{});
  const y=new Date(Date.now()+7*3600e3);const iso=(n)=>new Date(y.getTime()+n*86400e3).toISOString().slice(0,10);opt.data.date_from=iso(1);opt.data.date_to=iso(14);
  s.opt=opt;api.on(c=>c.route==='/fulfillment-options',c=>o.onOptions?o.onOptions(c,opt,X):{json:opt});
  api.on(c=>c.route==='/promotions',()=>({json:E([{id:1,title:'Miễn phí giao hàng cho đơn từ 500.000 ₫',badge:'Miễn phí ship',voucher_code:'FREESHIP',tone:'primary'},{id:2,title:'Giảm 5% cho đơn từ 1 triệu',badge:'-5%',voucher_code:'HOANAM5',tone:'primary'}])}));
  api.on(c=>c.route==='/vouchers/quote',c=>o.quote?o.quote(JSON.parse(c.body),E,X):{status:422,json:X('VOUCHER_INVALID','x',{code:['Mã không đúng.']})});
  s.gio=async(n=1,sl=[1])=>{await s.go('/products',1200);const b=p.locator('.hn-page').last().locator('.order-add-button:not(.order-add-button--preorder,.order-add-button--request)');for(let i=0;i<n;i++){await b.first().click();await s.w(350)}
    await p.evaluate(([sl])=>{const k='hn-order-cart-v1';const c=JSON.parse(localStorage.getItem(k));c.lines.forEach((l,i)=>{l.quantity=sl[i]??1});localStorage.setItem(k,JSON.stringify(c))},[sl]);};
  s.dien=async(method='PICKUP')=>{await F.fillRecipient(s,{method});if(method==='DELIVERY')await F.fillDelivery(s);await F.saveSheet(p);await s.w(500)};
  s.bar=()=>p.evaluate(()=>{const hien=e=>e&&e.getClientRects().length>0;const b=[...document.querySelectorAll('.order-sticky-bar')].filter(hien).pop();const o=[...document.querySelectorAll('.order-place')].filter(hien).pop();const k=b||o?.closest('aside')||o;return{chu:(k?k.innerText:'(ẩn)').replace(/\n+/g,' | '),khoa:o?.getAttribute('aria-disabled'),dang:o?.getAttribute('aria-busy')}});
  s.ma=async(m)=>{await F.applyVoucher(p,m);await s.w(700)};
  s.doi=async(m)=>{await p.locator('.order-row--recipient').click();await s.w(600);await p.evaluate(m=>document.querySelector('input[name=fulfillment_method][value='+m+']').click(),m);await s.w(400);if(m==='PICKUP')await p.evaluate(()=>document.querySelector('input[name=pickup_point_id]')?.click());await s.w(300);await p.locator('.order-form-sheet .hn-sheet__foot .order-button').click();await s.w(500)};
  s.hang=()=>p.evaluate(()=>[...document.querySelectorAll('.order-rows > *')].map(e=>e.innerText.replace(/\n+/g,' | ')));
  s.nut=()=>p.locator('.order-place:visible').first().click();
  s.bao=()=>p.evaluate(()=>[...document.querySelectorAll('.zaui-snackbar')].map(e=>e.innerText.replace(/\n+/g,' | ')).concat([...document.querySelectorAll('.order-sheet-error,.order-field-error')].map(e=>'Ô: '+e.innerText)));
  s.chup=(k)=>p.screenshot({path:`${O}/${ten}-${dev}-${k}.png`});
  try{await f(s,p,api)}catch(e){J(ten+' HONG',e.message.split('\n')[0]);await s.chup('hong')}
  const l=s.pageErrors.filter(x=>x!=='Object');if(l.length)J(ten+' lỗi trang',l.slice(0,3));await s.context.close()};
const SHIP=(b,E,X)=>b.code==='FREESHIP'?(b.fulfillment_method==='PICKUP'?{status:422,json:X('VOUCHER_NOT_APPLICABLE','x',{code:['Mã này chỉ áp dụng khi giao hàng tận nơi.']})}:b.items.reduce((t,i)=>t+i.quantity,0)>=2?{status:422,json:X('VOUCHER_NOT_APPLICABLE','x',{code:['Đơn của bạn đã được miễn phí giao hàng.']})}:{json:E({code:'FREESHIP',title:'Miễn phí giao hàng',discount:0,shipping_discount:30000,min_subtotal:500000,ends_at:null})})
  :{json:E({code:'HOANAM5',title:'Giảm 5%',discount:64500,shipping_discount:0,min_subtotal:1000000,ends_at:null})};
run(async()=>{
  await canh('can',{ma:'FREESHIP',quote:SHIP},async(s,p,api)=>{
    await s.gio(1,[1]);await s.go('/cart',1200);await s.dien('DELIVERY');await s.ma('FREESHIP');J('can đang dùng mã',[await s.bar(),(await s.hang())[2]]);await p.locator('.cart-line .order-quantity button').last().click();await s.w(1500);J('can tăng lên 2',[await s.bar(),(await s.hang())]);await s.chup('0');
    await s.doi('PICKUP');J('can nhận tại cửa hàng',[await s.bar(),(await s.hang())[2]]);await s.sc(99999);await s.w(300);await s.chup('1');
    await s.doi('DELIVERY');J('can giao tận nơi',[await s.bar(),(await s.hang())[2]]);await s.sc(99999);await s.w(300);await s.chup('2');
    let gui=null;api.on(c=>c.method==='POST'&&c.route==='/orders',(c,d)=>{gui=JSON.parse(c.body);return d(c)});
    await s.ev(()=>document.querySelector('.order-acknowledge')?.scrollIntoView({block:'center'}));await p.locator('.order-acknowledge input').check({force:true}).catch(()=>{});await s.nut();await s.w(1800);J('can gửi',[gui&&gui.voucher_code,await s.ev(()=>location.pathname)]);await s.chup('3');
  });
  await canh('ngay',{options:{time_slots:[{code:'08-12',label:'08:00 - 12:00'},{code:'13-17',label:'13:00 - 17:00'},{code:'18-20',label:'18:00 - 20:00'}]}},async(s,p)=>{
    const pt=s.opt.data.pickup_points[0];Object.assign(pt,{open_days:'1111110',open_time:'08:00',close_time:'17:30'});
    await s.gio(1);await s.go('/cart',1200);await s.dien('DELIVERY');
    await p.locator('.order-row--time').click();await s.w(600);
    await p.evaluate(()=>{const cn=[...document.querySelectorAll('input[name=requested_date]')].find(i=>new Date(i.value+'T00:00:00Z').getUTCDay()===0);cn.click();document.querySelectorAll('input[name=time_slot]')[2].click()});await s.w(500);await s.chup('0');
    await F.saveSheet(p);await s.w(400);J('chọn CN tối',(await s.hang())[1]);
    await p.locator('.order-row--recipient').click();await s.w(600);await p.evaluate(()=>document.querySelector('input[name=fulfillment_method][value=PICKUP]').click());await s.w(400);await p.evaluate(()=>document.querySelector('input[name=pickup_point_id]').click());await s.w(400);await s.chup('1');
    await p.locator('.order-form-sheet .hn-sheet__foot .order-button').click();await s.w(500);J('sang nhận tại cửa hàng',[(await s.hang())[1],await s.bao()]);await s.chup('2');
    await p.locator('.order-row--time').click();await s.w(600);J('khung giờ ở cửa hàng',await s.txt('#order-time_slot label, [name=time_slot]'));await s.chup('3');await p.goBack();await s.w(500);
    await p.locator('.order-row--recipient').click();await s.w(600);await p.evaluate(()=>document.querySelector('input[name=fulfillment_method][value=DELIVERY]').click());await s.w(400);
    await p.locator('.order-form-sheet .hn-sheet__foot .order-button').click();await s.w(500);J('về giao tận nơi',[(await s.hang())[1],await s.bao()]);
  });
  await canh('khoa',{},async(s,p,api)=>{
    await s.gio(2,[2,1]);await s.go('/cart',1200);await s.dien('PICKUP');api.on(c=>c.method==='POST'&&c.route==='/orders',(c,d)=>({...d(c),delayMs:3000}));
    await p.locator('.order-acknowledge input').check({force:true}).catch(()=>{});await s.nut();await s.w(500);J('khoa đang gửi',[await s.bar(),await s.ev(()=>[...document.querySelectorAll('.order-lock button')].every(b=>b.matches(':disabled')))]);await s.sc(0);await s.w(200);await s.chup('0');
    await s.w(3600);J('khoa xong',[await s.ev(()=>location.pathname),(await s.txt('.order-success__meta > div'))]);await s.chup('1');await s.sc(400);await s.w(300);await s.chup('2');
  });
  await canh('gia',{},async(s,p,api)=>{
    await s.gio(2,[3,1]);api.on(c=>c.route==='/products'&&c.query.has('ids[]'),(c,d)=>{const r=d(c);return{json:{...r.json,data:{...r.json.data,items:r.json.data.items.map((i,k)=>({...i,price:i.price+(k?0:60000)}))}}}});
    await s.go('/cart',1500);J('gia',[await s.bar(),await s.txt('.cart-line')]);await s.chup('0');await s.dien('PICKUP');J('gia điền xong',await s.bar());await s.sc(99999);await s.w(300);await s.chup('1');
  });
  await canh('gioihan',{options:{limits:{max_items:1,max_quantity:5}}},async(s,p)=>{
    await s.gio(2,[5,9]);await s.go('/cart',1500);J('gioihan',[await s.bar(),await s.txt('.cart-line')]);await s.dien('PICKUP');await p.locator('.order-acknowledge input').check({force:true}).catch(()=>{});await s.nut();await s.w(900);J('gioihan bấm đặt',[await s.bar(),await s.txt('.cart-line__stop')]);await s.chup('0');
    await p.locator('.order-quantity__input').nth(1).fill('99');await s.w(400);J('gõ 99',[await p.locator('.order-quantity__input').nth(1).inputValue(),await s.txt('.order-quantity__max')]);await s.chup('1');await s.nut();await s.w(700);J('gioihan 2 dòng',await s.bar());await s.sc(99999);await s.w(200);await s.chup('2');
  });
  {let lan=0;await canh('tai',{onOptions:(c,opt,X)=>{lan++;return lan<=2?{status:500,json:X('INTERNAL_ERROR')}:{json:opt,delayMs:2500}}},async(s,p)=>{
    await s.gio(1);await s.go('/cart',2500);J('tai lỗi',[await s.bar(),lan]);await s.sc(99999);await s.w(200);await s.chup('0');await s.nut();await s.w(700);J('tai bấm thử lại',await s.bar());if(!(await s.bar()).chu.includes('Điền')){await s.w(2500);await s.nut();await s.w(700)}J('tai đang tải',await s.bar());await s.chup('1');
    await s.nut();await s.w(300);J('tai bấm khi đang tải',await s.bar());await s.chup('2');await s.w(3200);J('tấm tự mở',[await p.locator('.order-form-sheet').count(),await s.bar()]);await s.chup('3');
  })}
  await canh('tuchoi',{},async(s,p,api)=>{
    await s.gio(1);await s.go('/cart',1200);await s.dien('DELIVERY');api.on(c=>c.method==='POST'&&c.route==='/orders',()=>({status:422,json:api.failure('VALIDATION_ERROR','x',{phone:['Số điện thoại này đang bị khóa.'],address:['Hoa Nam chưa giao tới địa chỉ này.']})}));
    await p.locator('.order-acknowledge input').check({force:true}).catch(()=>{});await s.nut();await s.w(1500);J('tuchoi',[await s.bao(),await p.locator('.order-form-sheet').count()]);await s.chup('0');await p.goBack();await s.w(600);J('tuchoi đóng tấm',[await s.bar(),(await s.hang())[0]]);await s.chup('1');
    await s.nut();await s.w(700);J('tuchoi mở lại',[await s.bao(),await p.locator('.order-form-sheet').count()]);await s.chup('2');
  });
  {let mode=200;await canh('ma',{ma:'HOANAM5',quote:(b,E,X)=>mode===200?SHIP(b,E,X):mode===500?{status:500,json:X('INTERNAL_ERROR')}:{status:422,json:X('VOUCHER_NOT_APPLICABLE','x',{code:['Mua thêm 710.000 ₫ để dùng mã này.']})}},async(s,p)=>{
    await s.gio(1);await s.go('/cart',1500);await s.dien('PICKUP');await s.ma('HOANAM5');J('ma dùng được',[await s.bar(),(await s.hang())[2]]);mode=500;await p.locator('.cart-line .order-quantity button').last().click();await s.w(1500);J('ma lỗi máy chủ',[await s.bar(),(await s.hang())[2]]);await s.sc(99999);await s.w(200);await s.chup('0');mode=422;await s.nut();await s.w(1500);J('ma không dùng được',[await s.bar(),(await s.hang())[2]]);await s.chup('1');
    await p.locator('.order-stop:visible .stage-link').click();await s.w(500);J('ma bỏ',[await s.bar(),(await s.hang())[2]]);await s.chup('2');
  })}
});
