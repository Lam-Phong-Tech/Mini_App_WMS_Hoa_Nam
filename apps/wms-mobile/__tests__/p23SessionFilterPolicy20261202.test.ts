import {p23SessionStatusOptions as options} from '../src/services/wms/p23SessionFilterPolicy';
const warehouse='01a226a7-f922-7248-8cb1-9d40d86e3dd3';
const meta={revision:'p23-session-evidence-r3',warehouseId:warehouse,countUnit:'SCAN_SESSION',
  lookupFilterScope:'VERIFIED_NEW_LOOKUP_WRITER_RECEIPTS_ONLY'};
test('decoded R3 receipt-backed LOOKUP supports its persisted COMPLETED status',()=>{
  expect(options('mini-app-p23-read-v4',meta,'LOOKUP',warehouse)).toEqual(['COMPLETED']);
});
test.each([
  ['ALL',meta,'mini-app-p23-read-v4',warehouse],
  ['OUTBOUND',meta,'mini-app-p23-read-v4',warehouse],
  ['LOOKUP',{...meta,lookupFilterScope:undefined},'mini-app-p23-read-v4',warehouse],
  ['LOOKUP',{...meta,revision:'p23-session-evidence-r2'},'mini-app-p23-read-v4',warehouse],
  ['LOOKUP',meta,'mini-app-p23-read-v3',warehouse],
  ['LOOKUP',meta,'mini-app-p23-read-v4','different-owner'],
  ['LOOKUP',{...meta,countUnit:'SCAN_EVENT'},'mini-app-p23-read-v4',warehouse],
] as const)('rejects unsupported or foreign scope %#',(source,m,contract,owner)=>{
  expect(options(contract,m,source,owner)).toEqual([]);
});
