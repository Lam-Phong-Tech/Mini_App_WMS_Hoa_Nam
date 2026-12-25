import {p23ReadMetadata,logP23FilterRead} from '../src/services/wms/p23ReadEvidence';
const id='11111111-1111-4111-8111-111111111111',request='22222222-2222-4222-8222-222222222222';

test('filter diagnostic correlates decoded status/counts without publishing input or payload secrets',()=>{
  const sink=jest.spyOn(console,'log').mockImplementation(()=>{});
  try{
    const receipt=p23ReadMetadata('/api/v1/mini-app/scan-sessions',{status:200,data:{},header:()=>request},
      {request_id:request,revision:'p23-session-evidence-r3'},'mini-app-p23-read-v4','mini-app-p23-read-v4');
    logP23FilterRead(receipt,{source_type:'LOOKUP',status:'COMPLETED',date_mode:'ALL',keyword:'PRIVATE_KEYWORD',cursor:'PRIVATE_CURSOR'},
      {total:null,availableTotal:1,hasMore:false,note:'PRIVATE_NOTE'},[{id,status:'COMPLETED',sourceType:'LOOKUP'}],['COMPLETED']);
    const line=sink.mock.calls.at(-1)![0] as string;
    const d=JSON.parse(line.slice(line.indexOf('{')));
    expect(d).toMatchObject({requestId:request,total:null,availableTotal:1,query:{source:'LOOKUP',status:'COMPLETED',dateMode:'ALL',searchPresent:true,cursorPresent:true},rows:[{id,status:'COMPLETED',source:'LOOKUP'}]});
    for(const value of ['PRIVATE_KEYWORD','PRIVATE_CURSOR','PRIVATE_NOTE'])expect(line).not.toContain(value);
  }finally{sink.mockRestore();}
});
test('P23 actual requested v4/response v3 is explicit, with no payload acceptance claim',()=>{
  const r=p23ReadMetadata('/api/v1/mini-app/history/scan-sessions/'+id,{status:200,header:()=>request,data:{token:'BODY_SECRET'}},
    {contract:'mini-app-p08-v1',request_id:request,actor:'PRIVATE_NAME',note:'PRIVATE_NOTE'},'mini-app-p23-read-v3','mini-app-p23-read-v4');
  expect(r).toMatchObject({family:'P23_DETAIL',requestId:request,bodyRequestId:request,responseContract:'mini-app-p23-read-v3',
    requestContractHeaderSent:true,requestedContract:'mini-app-p23-read-v4',v4Advertised:false,payloadOrFieldAcceptanceClaimed:false});
  for(const value of [id,'BODY_SECRET','PRIVATE_NAME','PRIVATE_NOTE'])expect(JSON.stringify(r)).not.toContain(value);
});
test('list v4 metadata and absent request header remain separate facts',()=>{
  expect(p23ReadMetadata('/api/v1/mini-app/scan-sessions',{status:200,data:{}},{contract:'mini-app-p23-read-v4'},'mini-app-p23-read-v4',undefined))
    .toMatchObject({family:'P23_LIST',requestContractHeaderSent:false,requestedContract:null,v4Advertised:true,requestId:null});
});
test('R2 revision is a finite transport fact, separate from payload or native acceptance',()=>{
 const response={status:200,data:{}};
 expect(p23ReadMetadata('/api/v1/mini-app/scan-sessions',response,{revision:'p23-session-evidence-r2'},'mini-app-p23-read-v4','mini-app-p23-read-v4'))
  .toMatchObject({responseRevision:'p23-session-evidence-r2',revisionSupported:true,payloadOrFieldAcceptanceClaimed:false});
 const invalid=p23ReadMetadata('/api/v1/mini-app/history/scan-sessions/'+id,response,{p23_revision:'SECRET_UNKNOWN_REVISION'},'mini-app-p23-read-v4','mini-app-p23-read-v4');
 expect(invalid?.responseRevision).toBeNull();expect(invalid?.revisionSupported).toBe(false);expect(JSON.stringify(invalid)).not.toContain('SECRET_UNKNOWN_REVISION');
});
test.each(['https://outside.invalid/api/v1/mini-app/scan-sessions','/api/v1/users/'+id,
 '/api/v1/mini-app/history/scan-sessions/not-a-uuid','/api/v1/mini-app/scan-sessions?token=SECRET'])('unrelated or unbounded route is never logged: %s',path=>{
  expect(p23ReadMetadata(path,{status:200,data:{}},{},'mini-app-p23-read-v3',undefined)).toBeNull();
});
test.each([401,403,500])('failed transport %s cannot become a successful contract receipt',status=>{
  expect(p23ReadMetadata('/api/v1/mini-app/scan-sessions',{status,data:{}},{},'mini-app-p23-read-v3',undefined)).toBeNull();
});
test('unsupported contracts and malformed request IDs cannot enter evidence',()=>{
  expect(p23ReadMetadata('/api/v1/mini-app/scan-sessions',{status:200,data:{}},{},'unknown',undefined)).toBeNull();
  const r=p23ReadMetadata('/api/v1/mini-app/scan-sessions',{status:200,data:{},header:()=> 'not-an-id'},{request_id:'TOKEN_SECRET'},'mini-app-p23-read-v3',undefined);
  expect(r?.requestId).toBeNull();expect(r?.bodyRequestId).toBeNull();expect(JSON.stringify(r)).not.toContain('TOKEN_SECRET');
});
test('objects cannot masquerade as finite contract strings and publish arbitrary content',()=>{
  const masked={toString:()=> 'mini-app-p23-read-v3',secret:'OBJECT_SECRET'};
  expect(p23ReadMetadata('/api/v1/mini-app/scan-sessions',{status:200,data:{}},{},masked,undefined)).toBeNull();
  const r=p23ReadMetadata('/api/v1/mini-app/scan-sessions',{status:200,data:{}},{contract:masked},'mini-app-p23-read-v3',undefined);
  expect(r?.envelopeContract).toBeNull();expect(JSON.stringify(r)).not.toContain('OBJECT_SECRET');
});
