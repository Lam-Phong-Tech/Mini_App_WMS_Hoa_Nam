import test from 'node:test';
import assert from 'node:assert/strict';
import {preserveP14StrongEtag} from './p14-proxy-transport.mjs';
const id='11111111-1111-4111-8111-111111111111';
for (const [method, suffix] of [['GET','close-check'],['GET','summary'],['GET','requests/'+id],['POST','end']]) {
  test(method+' P14 '+suffix+' preserves request keys and asks for strong version transport',()=>{
    let dispatch;
    preserveP14StrongEtag({on:(event,listener)=>{assert.equal(event,'proxyReq');dispatch=listener;}});
    const headers={'Idempotency-Key':'original','If-Match':'"1"','X-Draft-Version':'1'};
    const request={method,path:'/api/v1/mini-app/work-shifts/'+id+'/'+suffix+'?warehouse_id='+id,setHeader:(key,value)=>{headers[key]=value;}};
    dispatch(request);
    assert.deepEqual(headers,{'Idempotency-Key':'original','If-Match':'"1"','X-Draft-Version':'1','Accept-Encoding':'identity'});
  });
}
for (const [method,path] of [['POST','/api/v1/auth/recovery-requests'],['PATCH','/api/v1/mini-app/work-shifts/'+id+'/end'],['GET','/api/v1/mini-app/work-shifts/'+id+'/summary/extra'],['GET','/api/v1/auth/me']]) {
  test('unrelated transport untouched: '+method+' '+path,()=>{
    let dispatch;
    preserveP14StrongEtag({on:(_event,listener)=>{dispatch=listener;}});
    dispatch({method,path,setHeader:()=>{assert.fail('Unrelated header mutation');}});
  });
}
