/* Bản dữ liệu thật chạy ngoại tuyến: mọi lời gọi curl của bộ công cụ được trả từ tệp trong máy. */
const cp=require('node:child_process');const fs=require('fs');const path=require('path');
const Z=require('path').resolve(__dirname,'../../../.tmp/audit');
const SP=JSON.parse(fs.readFileSync(Z+'/that/sp.json','utf8')).filter(x=>x.name.length<200);
const env=(data,meta={})=>({success:true,message:'OK',data,meta:{request_id:'qa',...meta},error_code:null,errors:null});
const catMap=new Map();for(const x of SP){const k=x.category.code;const c=catMap.get(k)||{code:k,name:x.category.name,domain:x.domain,product_count:0};c.product_count++;catMap.set(k,c)}
const CATS=[...catMap.values()].sort((a,b)=>b.product_count-a.product_count);
CATS.push({code:'BATTERY_CHARGER',name:'Pin & sạc',domain:'ACCESSORIES',product_count:0},{code:'DRILL_BITS',name:'Mũi khoan & đầu vít',domain:'ACCESSORIES',product_count:0},{code:'BLADES',name:'Lưỡi cắt & đá mài',domain:'ACCESSORIES',product_count:0});
const fold=(s)=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
const OPT={gia:false};
const withPrice=(x,i)=>OPT.gia==='lon'?{...x,price:12490000+(i%40)*1370000,list_price:14890000+(i%40)*1370000,sku_id:x.id,pack_size:4,unit:'Chiếc',price_tiers:[{min_quantity:4,unit_price:Math.round((12490000+(i%40)*1370000)*.97)}]}:OPT.gia?{...x,price:1290000+(i%40)*137000,...(i%5===0?{list_price:1490000+(i%40)*137000}:{}),sku_id:x.id,pack_size:i%7===0?20:4,unit:'Chiếc',...(i%4===0?{price_tiers:[{min_quantity:4,unit_price:Math.round((1290000+(i%40)*137000)*.97)}]}:{})}:x;
const ALL=()=>SP.map(withPrice);
const list=(q)=>{let items=ALL();const text=fold(q.get('q'));if(text)items=items.filter(x=>text.split(/\s+/).every(t=>fold(x.name+' '+x.primary_code+' '+x.category.name).includes(t)));
  if(q.get('domain'))items=items.filter(x=>x.domain===q.get('domain'));if(q.get('category'))items=items.filter(x=>x.category.code===q.get('category'));
  if(q.get('sort')==='name_asc')items=[...items].sort((a,b)=>a.name.localeCompare(b.name,'vi'));
  const limit=Number(q.get('limit')||20);const from=Number(q.get('cursor')||0);const page=items.slice(from,from+limit);const more=from+limit<items.length;
  return env({items:page,page_info:{limit,total:items.length,has_more:more,next_cursor:more?String(from+limit):null}})};
const today=new Date();const iso=(d)=>new Date(today.getTime()+d*864e5).toISOString().slice(0,10);
const reply=(route,q)=>{
  if(route==='/config')return env({contract_version:'qa',contact:{hotline:'0900 000 000',zalo_oa_url:'https://zalo.me/0000000000',zalo_oa_id:'0000000000',fanpage_url:'https://facebook.com/qa',fanpage_id:'1'},support_hours:{weekday:{open:'08:00',close:'17:00'},saturday:{open:'08:00',close:'12:00'}},privacy:{url:'https://example.com/p',version:'v1'},quote_request:{max_items:20,max_quantity:9999},maintenance:{enabled:false,message:null},feature_flags:{catalogue_enabled:true,quote_request_enabled:true,quote_request:true,orders:true}});
  if(route==='/health/version')return env({status:'ok'});
  if(route==='/home')return env({domains:[{code:'POWER_TOOLS',name:'Máy công cụ'},{code:'HAND_TOOLS',name:'Dụng cụ cầm tay'},{code:'ACCESSORIES',name:'Phụ kiện'}],sections:[{code:'NEWEST',title:'Sản phẩm mới',items:ALL().slice(0,10)}]});
  if(route==='/categories')return env({items:CATS});
  if(route==='/facets')return env({category:CATS.map(c=>({code:c.code,name:c.name,count:c.product_count})),power_source:[],feature:[],spec:[]});
  if(route==='/fulfillment-options')return env({methods:[{code:'DELIVERY',enabled:true},{code:'PICKUP',enabled:true}],shipping_fee:30000,free_shipping_from:3000000,date_from:iso(1),date_to:iso(14),time_slots:[{code:'AM',label:'Sáng'},{code:'PM',label:'Chiều'}],pickup_points:[{id:'p1',code:'P1',name:'Kho mẫu',address:'Địa chỉ mẫu',open_days:'1111110',open_time:'08:00',close_time:'17:00',ready_after:'SAME_DAY_4H'}],privacy_version:'v1',limits:{max_items:20,max_quantity:9999}});
  if(route==='/products'){if(q.has('ids[]')){const ids=q.getAll('ids[]');const a=ALL();const items=ids.map(i=>a.find(x=>x.id===i)).filter(Boolean);return env({items,missing_ids:ids.filter(i=>!items.some(x=>x.id===i))})}return list(q)}
  const m=/^\/products\/([^/]+)(\/related)?$/.exec(route);if(m){const a=ALL();const x=a.find(y=>y.slug===m[1]||y.id===m[1]);if(m[2])return env({items:a.filter(y=>x&&y.category.code===x.category.code&&y.id!==x.id).slice(0,8),page_info:{limit:8,has_more:false,next_cursor:null}});return x?env({...x,specifications:x.specifications||{},variants:[]}):null}
  return null;
};
const o1=cp.execFileSync,o2=cp.execFile;
cp.execFileSync=function(cmd,args,o){if(cmd==='curl'){const u=new URL(args[args.length-1]);const r=decodeURIComponent(u.pathname.split('/api/v1/public')[1]);return JSON.stringify(reply(r,u.searchParams))+'\n200 0.01'}return o1.apply(this,arguments)};
cp.execFile=function(cmd,args,cb){if(cmd==='curl'){setImmediate(()=>cb(new Error('ngoại tuyến')));return {}}return o2.apply(this,arguments)};
const R=require('../rv.cjs');
fs.mkdirSync(Z+'/that/img',{recursive:true});
const imgs=fs.readdirSync(Z+'/that/img').filter(f=>!f.endsWith('.tam')).map(f=>Z+'/that/img/'+f);
// Máy mới chưa có ảnh sản phẩm lưu sẵn: dùng tạm ảnh có trong kho mã.
if(!imgs.length)imgs.push(path.resolve(__dirname,'../../../docs/brand/hoanam-icon-512.png'));
const openReal=async(o={})=>{OPT.gia=o.gia||false;const s=await R.open({...o,build:'http'});
  await s.context.route(/images\.bigk\.click/,async(route)=>{const url=route.request().url();if(o.anh===false)return route.abort();let h=0;for(const ch of url)h=(h*31+ch.charCodeAt(0))>>>0;const crypto=require('crypto');const own=Z+'/that/img/'+crypto.createHash('md5').update(url).digest('hex');const f=fs.existsSync(own)?own:imgs[h%imgs.length];const b=fs.readFileSync(f);const type=b[0]===0x89?'image/png':b.slice(8,12).toString()==='WEBP'?'image/webp':'image/jpeg';return route.fulfill({status:200,contentType:type,body:b}).catch(()=>undefined)});
  s.api.on((c)=>c.method==='GET'&&reply(c.route,c.query)!==null,(c)=>({json:reply(c.route,c.query),delayMs:o.tre||0}));
  return s};
module.exports={...R,openReal,SP,CATS,reply,env};
