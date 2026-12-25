/** Truthful iOS identity. Never reuse the Android prefix to get around an edge rule. */
export const USER_AGENT_PREFIX='WMSHoaNam-iOS/';
export const APP_VERSION='1.0.132';
export const USER_AGENT=USER_AGENT_PREFIX+APP_VERSION;
export const EDGE_MITIGATED_HEADER='cf-mitigated';
export const APP_REQUEST_ID_HEADER='x-request-id';
export const EDGE_BLOCK_EVIDENCE='iOS edge allowance requires a real DEV health read.';
export function isEdgeBlocked(status:number,headers?:{get?:(name:string)=>string|null},body?:unknown):boolean {
  if(status!==403)return false;
  const mitigated=headers?.get?.(EDGE_MITIGATED_HEADER);if(typeof mitigated==='string'&&mitigated.length>0)return true;
  if(body&&typeof body==='object'){
    const value=body as Record<string,unknown>;
    if(typeof value.error_code==='number'||typeof value.error_name==='string'||typeof value.ray_id==='string')return true;
  }
  const requestId=headers?.get?.(APP_REQUEST_ID_HEADER);return typeof requestId!=='string'||requestId.length===0;
}
