/** R10-equivalent synthetic DTOs for the isolated local review entry only. */
import * as m from '../../__tests__/fixtures/p12Protocol';
import * as mix from '../../__tests__/fixtures/p12Mixed';
import r10 from '../../handoff/P12/LOCAL_UAT_R10_20261013/reference/r10-data.json';
const canonical=(s:string)=>({posted:'POSTED',draft:'DRAFT',cancelled:'CANCELLED',waiting:'SCANNING',received:'RECEIVED',checking:'CHECKING',ready:'COMPLETED',returned:'RETURNED',processing:'REPAIRING',warrantyWaiting:'RECEIVED'}[s]??'SCANNING');
const iso=(d:any,time=d.time)=>d.day+'T'+time+':00+07:00';
const utc=(d:any)=>new Date(iso(d)).toISOString();
const formatDocNumber = (num: string, day: string, time: string, idx: number) => {
  const prefix = num?.includes('-') ? num.split('-')[0] : (num?.slice(0, 2) || 'CT');
  const dStr = (day || '20261116').replace(/[^0-9]/g, '');
  const tStr = (time || '090000').replace(/[^0-9]/g, '').padEnd(6, '0').slice(0, 6);
  return `${prefix}-${dStr}${tStr}`;
};
const seed=r10.map((d:any,i:number)=>{
  const formattedNo = formatDocNumber(d.number, d.day, d.time, i);
  return {...d,id:m.id(200+i),number:formattedNo,doc_no:formattedNo,status:canonical(d.status),originalStatus:d.status};
});
const detailRow=(d:any)=>{const source=d.type==='warranty'?m.warrantyRow():m.stock(d.type,d.type==='inbound'?10:11);const row={...source,id:d.id,warranty_case_id:d.id,doc_no:d.doc_no,warranty_case_code:d.doc_no,status:d.status,version:1,dst_warehouse_id:m.warehouse,src_warehouse_id:m.warehouse,warehouse_id:m.warehouse,created_at:iso(d),posted_at:d.status==='POSTED'?iso(d,'17:30'):null,note:d.note,source_name:d.partner,recipient_name:d.partner,customer_name:d.partner,customer_name_redacted:false,warehouse:{name:'Kho Hoa Nam'},created_by_name:d.actor,status_history:(d.events??[]).map((e:any,i:number)=>({id:m.id(800+i),stock_document_id:d.id,action:e.label,created_at:iso({...d,time:e.time}),changed_by:e.actor,note:e.description,to_status:i===3?'POSTED':i===0?'DRAFT':'SCANNING'}))};return m.record(row,d.type,true);};
export function makeR10Transport(scenario:string){let retry=0;const binary=new TextEncoder().encode('%PDF-1.4\n% Local isolated bytes\n%%EOF');const fn:any=async(path:string,q:any,signal?:AbortSignal)=>{if(signal?.aborted)throw new DOMException('Aborted','AbortError');if(scenario==='loading')await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,60000);signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));},{once:true});});if(scenario==='error'&&retry++<1)return m.response({success:false,code:'LOCAL_READ_ERROR'},503);if(path.endsWith('/inbound/suppliers'))return m.response({...m.suppliers(q),data:m.suppliers(q).data.map((r:any,i:number)=>({...r,name:i?'Công ty Thiên Long':'Công ty Minh Phát'}))});
const byId=seed.find((d:any)=>path.includes(d.id));
if(path==='/api/v1/mini-app/documents'){const rows=(scenario==='empty'?[]:seed).map((d:any,i:number)=>{const r=mix.row(d.type.toUpperCase(),200+i,utc(d));r.document_no=d.doc_no;r.status=r.source_status=d.status;r.status_key=r.source+':'+d.status;r.p12.status.canonical=d.status;r.partner.display_name=d.type==='warranty'?null:d.partner;return r;});return m.response(mix.response(q,rows),200,{'X-Content-Type-Options':'nosniff','Vary':'Authorization'});}
if(path.endsWith('/download'))return new Response(binary,{headers:{'Content-Type':'application/pdf','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const d=byId??seed[0];
if(path.endsWith('/scan-entries')){let entries:any[]=[];(d.lines??[]).forEach((l:any,i:number)=>{for(let n=0;n<l.quantity;n++)entries.push({id:m.id(3000+i*30+n),line_id:m.id(3100+i),document_id:d.id,sku_id:m.id(3200+i),sku_code:l.sku,sku_name:l.name,unit:l.unit,quantity:1,item_id:m.id(3300+i*30+n),status:'ACTIVE',raw_code:l.serials?.[n]??null,serial_number:l.serials?.[n]??null,candidate_serial_number:null});});if(q.status==='REMOVED')entries=[];if(scenario==='missing')entries=entries.map((r:any)=>({...r,quantity:null,unit:null,serial_number:null}));const sum=m.summary(entries);const data=entries.slice(((q.page??1)-1)*20,(q.page??1)*20);return m.response(m.scans(d.id,q.status??'ACTIVE',q,data,sum));}
if(path.endsWith('/attachments')){const files=(scenario==='files-empty'?[]:d.attachments??[]).map((f:any,i:number)=>({...m.attachment(d.type,d.id),id:m.id(4000+i),file_name:f.name,file_size_bytes:binary.length}));return m.response(m.files(d.type,d.id,q,files));}
if(path.endsWith('/events'))return m.response(m.warranty('events',[],q));
if(byId){const r=detailRow(d);return m.response(d.type==='warranty'?m.warranty('detail',r,q):m.detail(r,d.type));}
const type=path.includes('outbound')?'outbound':path.includes('warranty')?'warranty':'inbound';let selected=seed.filter((r:any)=>r.type===type);if(q.keyword||q.search)selected=selected.filter((r:any)=>(r.doc_no+' '+r.partner).toLowerCase().includes((q.keyword??q.search).toLowerCase()));if(q.status)selected=selected.filter((r:any)=>r.status===q.status);if(type==='warranty')return m.response(m.warranty('list',selected.map(detailRow),q));return m.response(m.list(type,q,selected.slice(((q.page??1)-1)*20,(q.page??1)*20).map(detailRow),selected.length));};fn.seed=seed;return fn;}
