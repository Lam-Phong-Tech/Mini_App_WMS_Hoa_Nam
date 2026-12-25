import {fetchP04SupplierById,fetchP04Suppliers} from '../src/features/inbound/p04Directory';
import type {Session} from '../src/auth/session';
const warehouse='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const supplierId='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const session:Session={accessToken:'fixture-only',userId:'actor',authSessionId:'session',activeWarehouseId:warehouse};
function fixture(){
  const body={success:true,data:[{id:supplierId,name:'NCC từ nguồn',code:'NCC-007' as unknown,status:'ACTIVE',version:2,updated_at:'2026-10-07T08:00:00Z'}],
    meta:{contract:'mini-app-p04-v1',source:'inbound_suppliers',scope:'GLOBAL',page:1,per_page:20,total:1,last_page:1}};
  const client={get:jest.fn(async()=>({status:200,data:body}))};
  const deps={client:client as unknown as NonNullable<Parameters<typeof fetchP04Suppliers>[4]>['client'],getSession:()=>session};
  return {body,client,deps};
}
test('the selected supplier code is matched by UUID through the supported directory GET without new query fields',async()=>{
  const f=fixture();
  const result=await fetchP04SupplierById(warehouse,supplierId,undefined,f.deps);
  expect(result).toMatchObject({id:supplierId,code:'NCC-007'});
  expect(f.client.get).toHaveBeenCalledWith('/api/v1/mini-app/inbound/suppliers',{query:{q:'',status:'ACTIVE',page:1,per_page:20},signal:undefined});
});
test('a broad or wrong-identity response cannot supply another company code',async()=>{
  const f=fixture();f.body.data[0].id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  await expect(fetchP04SupplierById(warehouse,supplierId,undefined,f.deps)).resolves.toBeUndefined();
});
test('an account/warehouse change before the code response discards the read',async()=>{
  const f=fixture();let current=session;
  f.client.get.mockImplementation(async()=>{current={...session,activeWarehouseId:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'};return {status:200,data:f.body};});
  await expect(fetchP04SupplierById(warehouse,supplierId,undefined,{...f.deps,getSession:()=>current})).rejects.toMatchObject({kind:'cancelled'});
});
test('legacy missing supplier code stays missing instead of receiving a prototype code',async()=>{
  const f=fixture();delete (f.body.data[0] as {code?:unknown}).code;
  const result=await fetchP04SupplierById(warehouse,supplierId,undefined,f.deps);
  expect(result?.code).toBeUndefined();
});
test.each([7,'', 'X'.repeat(65)])('malformed business code is rejected: %s',async code=>{
  const f=fixture();f.body.data[0].code=code;
  await expect(fetchP04SupplierById(warehouse,supplierId,undefined,f.deps)).rejects.toMatchObject({code:'INVALID_SUPPLIER_RESPONSE'});
});
