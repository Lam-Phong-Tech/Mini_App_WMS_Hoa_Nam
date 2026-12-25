/* Bộ dò lỗi giao diện: chạy trong trang, trả về danh sách {k, sel, t, d}. Đo trên phần đang thấy và cả trang. */
window.__bodo=(zoom=1,gutter=16)=>{
  const out=[];const seen=new Set();
  const W=innerWidth,H=innerHeight;
  const cls=(e)=>{const c=(e.getAttribute&&e.getAttribute('class')||'').trim().split(/\s+/).filter(Boolean).slice(0,3).join('.');return e.tagName.toLowerCase()+(c?'.'+c:'')};
  const path=(e)=>{const a=[];let n=e;for(let i=0;n&&n.tagName&&i<3;i++){a.unshift(cls(n));n=n.parentElement}return a.join(' > ')};
  const add=(k,e,t,d)=>{const key=k+'|'+path(e)+'|'+String(t).slice(0,40);if(seen.has(key))return;seen.add(key);out.push({k,sel:path(e),t:String(t).replace(/\s+/g,' ').slice(0,90),d})};
  const pages=[...document.querySelectorAll('.hn-page')];const page=pages.pop();if(!page)return [{k:'KHONG-CO-TRANG',sel:'',t:'',d:''}];
  const sheet=[...document.querySelectorAll('.hn-sheet:not(.is-closing), .product-gallery-modal')].pop();
  const roots=sheet?[sheet]:[page,...document.querySelectorAll('.tab-bar')];
  const shown=(e)=>{if(!e.checkVisibility||!e.checkVisibility({opacityProperty:true,visibilityProperty:true,contentVisibilityAuto:true}))return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0};
  if(page.scrollWidth>page.clientWidth+1)add('TRAN-NGANG',page,`${page.scrollWidth}>${page.clientWidth}`,'');
  const clipOf=(e)=>{let n=e;while(n&&n!==document.documentElement){const c=getComputedStyle(n);if(/hidden|clip|auto|scroll/.test(c.overflowX+c.overflowY))return[n,c];n=n.parentElement}return[null,null]};
  const boxOf=(e)=>{let n=e;for(let i=0;n&&i<4;i++,n=n.parentElement){const c=getComputedStyle(n);const has=(c.backgroundColor!=='rgba(0, 0, 0, 0)'||c.backgroundImage!=='none'||parseFloat(c.borderTopWidth)>0)&&parseFloat(c.borderTopLeftRadius)>0;if(has)return n}return null};
  const texts=[];
  for(const root of roots){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const t=n.nodeValue;if(!t.trim())continue;const p=n.parentElement;if(!p||/^(script|style|title)$/i.test(p.tagName)||p.closest('svg'))continue;if(!shown(p))continue;const r=document.createRange();r.selectNodeContents(n);const rs=[...r.getClientRects()].filter(x=>x.width>0.5&&x.height>0.5);if(!rs.length)continue;const cs=getComputedStyle(p);if(parseFloat(cs.fontSize)<2)continue;if(p.closest('.order-visually-hidden,.sr-only,.availability-filter__label'))continue;if((()=>{let q=p;for(let i=0;q&&i<4;i++,q=q.parentElement){const c=getComputedStyle(q);if(/rect\(0/.test(c.clip)||(q.offsetWidth<=1&&q.offsetHeight<=1))return true}return false})())continue;const b=rs.reduce((a,x)=>({l:Math.min(a.l,x.left),r:Math.max(a.r,x.right),t:Math.min(a.t,x.top),b:Math.max(a.b,x.bottom)}),{l:1e9,r:-1e9,t:1e9,b:-1e9});texts.push({n,p,t,rs,b,cs})}}
  // dòng của một phần tử khối: gom rect theo top
  const linesOf=(x)=>{const L=[];for(const r of x.rs){const l=L.find(a=>Math.abs(a.t-r.top)<r.height*.5);if(l){l.l=Math.min(l.l,r.left);l.r=Math.max(l.r,r.right)}else L.push({t:r.top,l:r.left,r:r.right,h:r.height})}return L};
  for(const x of texts){const {n,p,t,b,cs}=x;
    const inCar=p.closest('.carousel__view, .chip-links--rail, .home-jobs__rail, .home-resume__recent, .category-thumbs, .availability-filter__options, .segmented-tabs, .detail-tabs, .pd-tabs, .support-hours__week, .chip-choice');
    const [clip]=clipOf(p);
    if(clip&&clip!==page&&!clip.closest('.hn-sheet__body')&&!/^(html|body)$/i.test(clip.tagName)){const c=clip.getBoundingClientRect();const ccs=getComputedStyle(clip);const sx=/auto|scroll/.test(ccs.overflowX),sy=/auto|scroll/.test(ccs.overflowY);
      if(!inCar){if(!sx&&(b.r>c.right+1.5||b.l<c.left-1.5)&&b.l<W&&b.r>0)add('CHU-BI-CAT-NGANG',p,t,`chữ ${Math.round(b.l)}–${Math.round(b.r)} khung ${Math.round(c.left)}–${Math.round(c.right)}`);
      if(!sy&&(b.b>c.bottom+3||b.t<c.top-3))add('CHU-BI-CAT-DOC',p,t,`chữ ${Math.round(b.t)}–${Math.round(b.b)} khung ${Math.round(c.top)}–${Math.round(c.bottom)} (${cls(clip)})`)}}
    const box=boxOf(p);if(box&&box!==page&&!(box.matches('.hn-sheet__panel')&&p.closest('.hn-sheet__body'))){const c=box.getBoundingClientRect();if(b.r>c.right+1||b.l<c.left-1||b.b>c.bottom+2.5||b.t<c.top-2.5){if(!p.closest('.count-badge,.swiper-slide:not(.swiper-slide-active)'))add('CHU-TRAN-KHUNG',p,t,`chữ ${Math.round(b.l)},${Math.round(b.t)}–${Math.round(b.r)},${Math.round(b.b)} khung ${cls(box)} ${Math.round(c.left)},${Math.round(c.top)}–${Math.round(c.right)},${Math.round(c.bottom)}`)}
      else if(b.r>c.right-3&&c.width<W-20&&!p.closest('.count-badge'))add('CHU-SAT-MEP',p,t,`cách mép phải ${(c.right-b.r).toFixed(1)}px trong ${cls(box)}`)}
    if(!inCar&&b.r>W+1&&b.l<W)add('CHU-RA-NGOAI-MAN',p,t,`phải ${Math.round(b.r)}>${W}`);
    const fs=parseFloat(cs.fontSize)/zoom;if(fs<(p.closest('.tab-bar,.count-badge,.filter-button')?10.9:12.9))add('CHU-NHO',p,t,fs.toFixed(1)+'px');
    // chỗ xuống dòng
    if(x.rs.length>1){const r=document.createRange();const brk=[];let last=null;for(let i=0;i<t.length;i++){r.setStart(n,i);r.setEnd(n,i+1);const q=r.getClientRects()[0];if(!q||q.width===0)continue;if(last!==null&&q.top>last+q.height*.5)brk.push(i);last=q.top}
      for(const i of brk){const L=t.slice(Math.max(0,i-14),i),R=t.slice(i,i+14);
        if(/Hoa\s*$/.test(L)&&/^\s*Nam/.test(R))add('GAY-HOA-NAM',p,L+'|'+R,'');
        if(/\d\s*$/.test(L)&&/^\s*(₫|đ\b|kg|mm|cm|m\b|V\b|W\b|Nm|A\b|J\b|vòng|%|Ah|chiếc|thùng|sản phẩm|phút|giờ)/.test(R)&&!/^\s*(chiếc|thùng|sản phẩm|phút|giờ)/.test(R))add('GAY-SO-DON-VI',p,L+'|'+R,'');
        if(/[\d.,]$/.test(L)&&/^[\d.,]/.test(R))add('GAY-GIUA-SO',p,L+'|'+R,'');
        if(/[–-]\s*$/.test(L)&&/\d[:\d]*\s*[–-]\s*$/.test(L)&&/^\s*\d/.test(R))add('GAY-KHOANG-GIO',p,L+'|'+R,'')}
      const lines=linesOf(x);if(lines.length>1&&/^(h1|h2|h3|button|b|strong)$/i.test(p.tagName)){const la=lines[lines.length-1],w=(la.r-la.l),mx=Math.max(...lines.map(l=>l.r-l.l));if(w<mx*.22&&brk.length){const tail=t.slice(brk[brk.length-1]).trim();if(tail.length<=4)add('TU-MO-COI',p,t,`dòng cuối "${tail}"`)}}}
    // nút hai dòng
    const btn=p.closest('button,a');if(btn&&btn.matches('.order-button,.stage-link,.chip-links button,.tab-bar__item,.filter-button')&&linesOf(x).length>1)add('NUT-XUONG-DONG',btn,t,`${linesOf(x).length} dòng, rộng ${Math.round(btn.getBoundingClientRect().width)}`);
    if(p.closest('.order-preview-price')&&p.closest('strong')&&linesOf(x).length>1)add('GIA-XUONG-DONG',p,t,'');
  }
  // cắt bằng line-clamp / ellipsis
  for(const root of roots)for(const e of root.querySelectorAll('*')){if(!shown(e))continue;const c=getComputedStyle(e);const lc=c.webkitLineClamp&&c.webkitLineClamp!=='none';if((lc&&e.scrollHeight>e.clientHeight+2)||(c.textOverflow==='ellipsis'&&e.scrollWidth>e.clientWidth+1))add('CHU-RUT-GON',e,e.textContent,lc?'clamp '+c.webkitLineClamp:'ellipsis')}
  // chữ đè chữ / bị che: chỉ phần đang thấy
  const vis=texts.filter(x=>x.b.b>0&&x.b.t<H&&x.b.r>0&&x.b.l<W);
  for(const x of vis){for(const r of x.rs.slice(0,3)){const cx=(Math.max(0,r.left)+Math.min(W,r.right))/2,cy=(r.top+r.bottom)/2;if(cx<=0||cx>=W||cy<=1||cy>=H-1)continue;const el=document.elementFromPoint(cx,cy);if(!el)continue;if(x.p.contains(el)||el.contains(x.p))continue;
      if(el.closest('.tab-bar,.app-bar,.order-sticky-bar,.action-bar,.detail-template__conversion,.zaui-snackbar,.pd-tabs,.detail-tabs,.versus__names,.hn-sheet__foot,.hn-sheet__head,#zalo-capsule-mock,.hn-sheet__top')&&!x.p.closest('.tab-bar,.app-bar,.order-sticky-bar,.action-bar,.detail-template__conversion,.hn-sheet__foot'))continue;
      const pe=getComputedStyle(x.p).pointerEvents;if(pe==='none')continue;
      const cover=getComputedStyle(el);const lab=el.closest('button,label,a');if(lab&&lab.contains(x.p))continue;
      const near=el.closest('article,li,section,header,footer,form,div');if(cover.opacity==='0')continue;
      if(!/::/.test(''))add('BI-CHE',x.p,x.t,`bởi ${path(el)}`);break}}
  for(let i=0;i<vis.length;i++)for(let j=i+1;j<vis.length;j++){const a=vis[i],c=vis[j];if(a.p===c.p||a.p.contains(c.p)||c.p.contains(a.p))continue;const ov=(p,q)=>{const w=Math.min(p.right,q.right)-Math.max(p.left,q.left),h=Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top);return w>3&&h>Math.min(p.height,q.height)*.34};if(a.rs.some(p=>c.rs.some(q=>ov(p,q)))){const ea=a.p.closest('.tab-bar,.app-bar,.order-sticky-bar,.action-bar,.detail-template__conversion,.zaui-snackbar,.pd-tabs,.detail-tabs,.versus__names,.hn-sheet__foot,.hn-sheet__head'),ec=c.p.closest('.tab-bar,.app-bar,.order-sticky-bar,.action-bar,.detail-template__conversion,.zaui-snackbar,.pd-tabs,.detail-tabs,.versus__names,.hn-sheet__foot,.hn-sheet__head');if(!!ea!==!!ec||(ea&&ea!==ec))continue;const sa=a.p.closest('.swiper-slide'),sc=c.p.closest('.swiper-slide');if(sa&&sc&&sa!==sc)continue;if(a.p.closest('.support-hub,.order-preview-host')&&a.p.closest('[aria-hidden=true]'))continue;add('CHU-DE-CHU',a.p,a.t.trim()+' ⟷ '+c.t.trim(),path(c.p))}}
  // vùng chạm
  for(const root of roots)for(const e of root.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=radio]')){if(!shown(e)||e.disabled)continue;const r=e.getBoundingClientRect();if(r.bottom<0||r.top>H||r.right<0||r.left>W)continue;if(e.matches('input[type=checkbox],input[type=radio],input[type=file]'))continue;if(getComputedStyle(e).pointerEvents==='none')continue;if(e.closest('.swiper-slide')&&(r.left<0||r.right>W))continue;
      const cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2;const hit=(x,y)=>{if(x<0||y<0||x>=W||y>=H)return null;const q=document.elementFromPoint(x,y);return q&&(q===e||e.contains(q)||(q.closest&&q.closest('label')&&q.closest('label').contains(e)))};
      if(hit(cx,cy)===false)continue;let up=0,dn=0,lf=0,rt=0;for(let d=1;d<=22;d++){if(hit(cx,cy-d)!==false)up=d;else break}for(let d=1;d<=22;d++){if(hit(cx,cy+d)!==false)dn=d;else break}for(let d=1;d<=22;d++){if(hit(cx-d,cy)!==false)lf=d;else break}for(let d=1;d<=22;d++){if(hit(cx+d,cy)!==false)rt=d;else break}
      const hh=up+dn+1,ww=lf+rt+1;if(hh<40||ww<40)add('VUNG-CHAM-NHO',e,(e.getAttribute('aria-label')||e.textContent||e.placeholder||'').trim(),`${ww}×${hh}`)}
  // ảnh
  for(const root of roots)for(const e of root.querySelectorAll('img')){if(!shown(e))continue;const r=e.getBoundingClientRect();if(e.complete&&!e.naturalWidth)add('ANH-HONG',e,e.src.slice(-50),'');else if(e.complete&&e.naturalWidth){const c=getComputedStyle(e);const a=e.naturalWidth/e.naturalHeight,b=r.width/r.height;if(c.objectFit==='fill'&&Math.abs(a-b)/a>.04&&!e.src.includes('svg'))add('ANH-MEO',e,e.src.slice(-40),`${a.toFixed(2)} vs ${b.toFixed(2)}`)}}
  // biểu tượng lệch chữ một dòng trong nút
  for(const root of roots)for(const e of root.querySelectorAll('button,a,summary,p,span')){if(!shown(e))continue;const c=getComputedStyle(e);if(!/flex/.test(c.display)||c.flexDirection!=='row')continue;const sv=[...e.children].find(k=>k.tagName.toLowerCase()==='svg');if(!sv)continue;const tx=texts.filter(x=>e.contains(x.p)&&(x.p===e||x.p.parentElement===e));if(tx.length!==1)continue;const x=tx[0];if(linesOf(x).length!==1)continue;const a=sv.getBoundingClientRect(),b=x.rs[0];const d=((a.top+a.bottom)/2)-((b.top+b.bottom)/2);if(Math.abs(d)>2.5)add('ICON-LECH',e,x.t,d.toFixed(1)+'px')}
  // hai nút cạnh nhau cao khác nhau / lệch nhau
  for(const root of roots)for(const e of root.querySelectorAll('*')){const k=[...e.children].filter(c=>/^(BUTTON|A)$/.test(c.tagName)&&shown(c));if(k.length<2||e.closest('.app-bar__row')||e.closest('.home-finder,.stage-search'))continue;for(let i=1;i<k.length;i++){const a=k[i-1].getBoundingClientRect(),b=k[i].getBoundingClientRect();if(Math.abs(a.top-b.top)<a.height*.5&&a.right<=b.left+2){if(Math.abs(a.height-b.height)>1.5)add('NUT-CAO-KHAC',k[i],k[i-1].textContent.trim().slice(0,20)+' / '+k[i].textContent.trim().slice(0,20),`${a.height.toFixed(0)} vs ${b.height.toFixed(0)}`)}}}
  // lề trái của tiêu đề và các khối chính
  if(!sheet){const lefts=[];for(const h of page.querySelectorAll('h1,h2')){if(!shown(h))continue;const c=getComputedStyle(h);if(c.textAlign==='center')continue;if(h.closest('.carousel__view,.hn-empty,.zalo-engage,.support-hours,.home-sheet,.home-resume__cart,.help-more,.order-peek,.lead-alternatives,.order-status-card,.stage-rows,.pick-list'))continue;const x=texts.find(q=>q.p===h);if(x)lefts.push([Math.round(x.b.l),h])}const mode=lefts.length&&[...new Set(lefts.map(l=>l[0]))].sort((a,b)=>lefts.filter(l=>l[0]===b).length-lefts.filter(l=>l[0]===a).length)[0];for(const [l,h] of lefts)if(Math.abs(l-mode)>1)add('LE-TIEU-DE-LECH',h,h.textContent,`${l} vs ${mode}`)}
  // khoảng cách giữa các khối chính
  const main=page.querySelector('.stage-sheet--page')||page.querySelector('.stage-sheet');if(main&&!sheet){const ks=[...main.children].filter(shown);const g=[];for(let i=1;i<ks.length;i++){const a=ks[i-1].getBoundingClientRect(),b=ks[i].getBoundingClientRect();g.push(`${cls(ks[i-1]).slice(0,34)}→${cls(ks[i]).slice(0,34)}:${Math.round(b.top-a.bottom)}`)}if(g.length)out.push({k:'NHIP',sel:'',t:g.join(' | '),d:''})}
  return out};
