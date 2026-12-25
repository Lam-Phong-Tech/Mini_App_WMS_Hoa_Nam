import {fetchP04Suppliers,fetchP04SupplierById} from '../src/features/inbound/p04Directory';
import type {Session} from '../src/auth/session';
const warehouse='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const session:Session={accessToken:'fixture-only',userId:'actor',authSessionId:'session',activeWarehouseId:warehouse};
function setup(){
 const body={success:true,data:[{id,name:'Honda Việt Nam',code:'NCC-001',display_name:'NCC-001 - Honda Việt Nam',code_status:'ASSIGNED',status:'ACTIVE',version:1,updated_at:'2026-10-08 03:00:22+00'}],
 meta:{contract:'mini-app-p04-v1',supplier_code_contract:'supplier-business-code-v1',source:'inbound_suppliers',scope:'GLOBAL',page:1,per_page:20,total:1,last_page:1}};
 const client={get:jest.fn(async()=>({status:200,data:body}))};
 const deps={client:client as unknown as NonNullable<Parameters<typeof fetchP04Suppliers>[4]>['client'],getSession:()=>session};
 return {body,client,deps};
}
test('live assigned label is preserved separately from the raw supplier name and UUID',async()=>{
 const f=setup();const result=await fetchP04Suppliers(warehouse,'',1,undefined,f.deps);
 expect(result.items[0]).toMatchObject({id,name:'Honda Việt Nam',code:'NCC-001',display_name:'NCC-001 - Honda Việt Nam',code_status:'ASSIGNED'});
});
test.each(['display_name','code_status'])('claimed supplier-code-v1 fails closed when %s contradicts the raw record',async field=>{
 const f=setup();(f.body.data[0] as Record<string,unknown>)[field]='wrong';
 await expect(fetchP04Suppliers(warehouse,'',1,undefined,f.deps)).rejects.toMatchObject({code:'INVALID_SUPPLIER_RESPONSE'});
});
test('lookup follows supported pagination and matches the UUID rather than a duplicate name',async()=>{
 const f=setup();const target={...f.body.data[0]};
 f.client.get.mockImplementation(async (_path?:unknown,options?:unknown)=>{
   const page=(options as {query:{page:number}}).query.page;
   return {status:200,data:{...f.body,data:page===1?Array.from({length:20},(_,i)=>({...target,id:'aaaaaaaa-aaaa-4aaa-8aaa-'+String(i).padStart(12,'0')})):[target],meta:{...f.body.meta,page,total:21,last_page:2}}};
 });
 const result=await fetchP04SupplierById(warehouse,id,undefined,f.deps);
 expect(result?.id).toBe(id);expect(result?.code).toBe('NCC-001');expect(f.client.get).toHaveBeenCalledTimes(2);
});
