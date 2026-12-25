import {ownerUuid,type OwnerDocumentTarget} from '../../app/ownerNavigation';
import type {P23V4Link} from '../../services/wms/p23V4Projection';
export type P23RelatedNavigation={owner:'document';target:OwnerDocumentTarget}|{owner:'component';caseId:string;documentId:string};
/** Recheck the exact authorized read target; its version never authorizes a write. */
export function p23RelatedNavigation(link:P23V4Link,related:readonly P23V4Link[],warehouse:string,permissions:readonly string[]):P23RelatedNavigation|undefined{
 const valid=(l:P23V4Link)=>{
  const routes={INBOUND:'inbound-documents',OUTBOUND:'outbound-documents',WARRANTY:'warranty-cases',COMPONENT_ISSUE:'warranty-component-issues'};
  return l&&Object.hasOwn(routes,l.kind)&&ownerUuid(l.id)&&l.warehouseId===warehouse&&ownerUuid(warehouse)
   &&l.readTarget?.method==='GET'&&l.readTarget.ownerPermissionRechecked===true
   &&l.readTarget.path==='/api/v1/mini-app/'+routes[l.kind]+'/'+l.id&&l.readTarget.query?.warehouse_id===warehouse
   &&Object.keys(l.readTarget.query).length===1&&permissions.includes('documents.read')
   &&(l.kind==='INBOUND'?permissions.includes('inbound.view'):l.kind==='OUTBOUND'?permissions.includes('outbound.view')
     :permissions.some(p=>p==='warranty.view'||p==='warranty.manage')&&(l.kind!=='COMPONENT_ISSUE'||permissions.includes('warranty.component_issue')));
 };
 if(!valid(link)||!related.some(l=>valid(l)&&JSON.stringify(l)===JSON.stringify(link)))return;
 if(link.kind==='COMPONENT_ISSUE'){
  const cases=related.filter(l=>l.kind==='WARRANTY'&&valid(l));
  return cases.length===1?{owner:'component',caseId:cases[0].id,documentId:link.id}:undefined;
 }
 return {owner:'document',target:{kind:link.kind==='INBOUND'?'inbound':link.kind==='OUTBOUND'?'outbound':'warranty',id:link.id,warehouseId:warehouse}};
}
