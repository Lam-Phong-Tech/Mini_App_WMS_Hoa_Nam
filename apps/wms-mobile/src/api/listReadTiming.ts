import type {Logger} from '../logging/logger';

const SOURCES:Readonly<Record<string,string>>={
  '/api/v1/auth/me':'IDENTITY',
  '/api/v1/mini-app/dashboard/summary':'HOME_SUMMARY',
  '/api/v1/mini-app/documents':'DOCUMENTS',
  '/api/v1/mini-app/history/records':'HISTORY',
  '/api/v1/mini-app/scan-sessions':'SCAN_SESSIONS',
};
const noop=()=>{};
/** Slow read timing only: fixed aliases, no query, identifiers, payloads or credentials. */
export function startListReadTiming(log:Pick<Logger,'warn'>,method:string,path:string) {
  const route=path.split('?')[0];
  const source=method==='GET'&&Object.hasOwn(SOURCES,route)?SOURCES[route]:undefined;
  if (!source) return noop;
  if(typeof performance==='undefined'||typeof performance.now!=='function')return noop;
  const clock=performance.now.bind(performance);
  let started:number;
  try {started=clock();}catch{return noop;}
  if(!Number.isFinite(started))return noop;
  let finished=false;
  return ()=>{
    if(finished)return;
    finished=true;
    try {
      const elapsedMs=Math.round(clock()-started);
      if(!Number.isFinite(elapsedMs)||elapsedMs<1000)return;
      log.warn('WMS_SLOW_LIST_READ',{source,elapsedMs});
    }
    catch { /* Diagnostic sink failure must not affect the original request/result. */ }
  };
}
