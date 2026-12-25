import {toAppError,type AppError} from '../../errors/AppError';
import type {LookupScanObservation} from '../../scanner/lookupObservation';
import type {LookupScanResult,LookupScanService} from '../../services/wms/lookupScan';
import type {LookupScanIntent,lookupScanJournal} from './lookupScanJournal';

export interface LookupScanState {
  phase:'IDLE'|'READY'|'SUBMITTING'|'CHECKING'|'UNKNOWN'|'SUCCEEDED'|'REJECTED';
  intent?:LookupScanIntent;result?:LookupScanResult;error?:AppError;
}
export function createLookupScanOwner(service:LookupScanService,journal:ReturnType<typeof lookupScanJournal>) {
  const current=journal.load(),firstPending=journal.pending()[0];
  const stored=current&&!['SUCCEEDED','REJECTED'].includes(current.phase)?current
    :firstPending?journal.select(firstPending.requestId):current;
  let state:LookupScanState=stored&&!['SUCCEEDED','REJECTED'].includes(stored.phase)
    ?{phase:stored.phase==='PREPARED'?'READY':'UNKNOWN',intent:stored}:{phase:'IDLE'};
  let busy=false,independentOf:string|undefined;const listeners=new Set<()=>void>();
  const set=(next:LookupScanState)=>{state=next;listeners.forEach(fn=>fn());};
  const owned=()=>{const row=state.intent?journal.get(state.intent.requestId):undefined;if(!row)throw Error('Yêu cầu lượt quét đã thay đổi.');return row;};
  function finish(result:LookupScanResult,row:LookupScanIntent) {
    if(result.receipt.state==='SUCCEEDED'||result.receipt.state==='REJECTED'){
      const next=journal.phase(row.requestId,result.receipt.state);set({phase:result.receipt.state,intent:next,result});
    } else {const next=journal.phase(row.requestId,'UNKNOWN');set({phase:'UNKNOWN',intent:next,result});}
  }
  async function submit() {
    if(busy||state.phase!=='READY')return;
    const row=owned();if(row.phase!=='PREPARED')return;
    busy=true;set({phase:'SUBMITTING',intent:row});
    try {finish(await service.submit(row,()=>{journal.phase(row.requestId,'DISPATCHED');}),row);}
    catch(error){const current=owned();
      if(current.phase==='PREPARED')set({phase:'READY',intent:current,error:toAppError(error)});
      else {
        const retained=journal.phase(row.requestId,'UNKNOWN');set({phase:'CHECKING',intent:retained});
        // A read of the original receipt is safe after either an HTTP rejection
        // or an ambiguous network outcome. Never re-submit the command here.
        try{finish(await service.reconcile(retained),retained);}
        catch(readError){set({phase:'UNKNOWN',intent:owned(),error:toAppError(readError)});}
      }
    } finally {busy=false;}
  }
  return {
    snapshot:()=>state,
    pending:()=>journal.pending(),
    subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
    async record(raw:string,observation:LookupScanObservation) {
      if(busy||state.phase!=='IDLE')return;
      const intent=journal.prepare(raw,observation,undefined,independentOf);independentOf=undefined;
      set({phase:'READY',intent});await submit();
    },
    submit,
    async check() {
      if(busy||state.phase!=='UNKNOWN')return;
      const row=owned();busy=true;set({phase:'CHECKING',intent:row});
      try{finish(await service.reconcile(row),row);}
      catch(error){set({phase:'UNKNOWN',intent:owned(),error:toAppError(error)});}
      finally{busy=false;}
    },
    next() {if(!busy&&state.phase==='REJECTED')set({phase:'IDLE'});},
    defer() {
      if(!busy&&state.phase==='UNKNOWN'&&state.intent&&state.result?.intentIsolation==='lookup-intent-isolation-v1'){
        independentOf=state.intent.requestId;set({phase:'IDLE'});
      }
    },
    select(requestId:string) {
      if(busy)return;const row=journal.select(requestId);independentOf=undefined;
      set({phase:row.phase==='PREPARED'?'READY':'UNKNOWN',intent:row});
    },
  };
}
