import {useEffect,useState} from 'react';
import {captureSessionScope,isSessionScopeCurrent} from '../../auth/session';
import type {LinkedHistoryRead,P23CurrentActorReference,P23CurrentCreatorReference} from '../../services/wms/linkedHistoryRead';
type Detail=Pick<Awaited<ReturnType<LinkedHistoryRead['session']>>,'evidence'|'latestEvent'|'batch'>;

/** One optional detail supplement, never a list-wide directory crawl. */
export function useP23CurrentActorReference(api:LinkedHistoryRead,detail:Detail|undefined,ownerKey:string){
  const needs=!!detail&&!detail.evidence&&!!(detail.latestEvent?.actorReference||detail.batch.creatorReference);
  const [state,setState]=useState<{detail?:Detail;ownerKey:string;value:P23CurrentActorReference|null;creator:P23CurrentCreatorReference|null;loading:boolean}>({ownerKey:'',value:null,creator:null,loading:false});
  useEffect(()=>{
    const controller=new AbortController(),captured=captureSessionScope();let alive=true;
    setState({detail,ownerKey,value:null,creator:null,loading:needs});
    if(detail&&needs){
      (async()=>detail.latestEvent?.actorReference
        ? {value:await api.currentEventActorReference(detail.latestEvent,controller.signal),creator:null}
        : {value:null,creator:await api.currentSessionCreatorReference(detail.batch,controller.signal)})().then(({value,creator})=>{
        if(alive&&!controller.signal.aborted&&isSessionScopeCurrent(captured))setState({detail,ownerKey,value,creator,loading:false});
      }).catch(()=>{
        if(alive&&!controller.signal.aborted&&isSessionScopeCurrent(captured))setState({detail,ownerKey,value:null,creator:null,loading:false});
      }); // A missing optional label must not hide the verified session.
    }
    return ()=>{alive=false;controller.abort();};
  },[api,detail,ownerKey,needs]);
  return state.detail===detail&&state.ownerKey===ownerKey?{reference:state.value,creatorReference:state.creator,loading:state.loading}:{reference:null,creatorReference:null,loading:needs};
}
