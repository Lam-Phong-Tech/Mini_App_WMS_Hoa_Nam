import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,NativeModules} from 'react-native';
import {checkCameraPermission,requestCameraPermission,type PermissionBackend,type CameraPermissionState} from './cameraPermission';
export interface CameraPermissionView {readonly state:CameraPermissionState;request():Promise<void>;recheck():Promise<void>}
type CameraBridge={cameraStatus():Promise<CameraPermissionState>;requestCamera():Promise<CameraPermissionState>};
const bridge=()=>NativeModules.WmsMediaPermissions as CameraBridge|undefined;
const valid=(value:unknown):value is CameraPermissionState=>['granted','denied','blocked','unavailable'].includes(String(value));
export function useCameraPermission(backend?:PermissionBackend):CameraPermissionView {
  const [state,setState]=useState<CameraPermissionState>('checking');
  const live=useRef(true),sequence=useRef(0),pending=useRef<Promise<void>|undefined>(undefined);
  const read=useCallback(async(ask:boolean)=>{
    if(pending.current)return pending.current;
    const ticket=++sequence.current;
    const operation=(async()=>{
      let next:CameraPermissionState='unavailable';
      try{if(backend)next=await(ask?requestCameraPermission(backend):checkCameraPermission(backend));
        else {const native=bridge();if(native){const result=await(ask?native.requestCamera():native.cameraStatus());if(valid(result))next=result;}}}
      catch{next='unavailable';}
      if(live.current&&ticket===sequence.current)setState(next);
    })();
    pending.current=operation;await operation;if(pending.current===operation)pending.current=undefined;
  },[backend]);
  const request=useCallback(()=>read(true),[read]),recheck=useCallback(()=>read(false),[read]);
  useEffect(()=>{live.current=true;void recheck();const sub=AppState.addEventListener('change',v=>{if(v==='active')void recheck();});
    return()=>{live.current=false;sequence.current++;sub.remove();};},[recheck]);
  return{state,request,recheck};
}
export type {CameraPermissionState};
