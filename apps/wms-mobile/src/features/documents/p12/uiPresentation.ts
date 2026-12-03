import type { State } from './controller';
import type { P16DataStateKind } from '../../system/P16DataState';
import {parseDocumentTimestamp,formatDocumentTimestamp} from '../../../services/wms/documentTimestamps';

/** A badge describes the source total; loaded rows and unknown totals differ. */
export function documentTabCount(page?: {paging?: {total?: number | null}}): string {
  const total = page?.paging?.total;
  return typeof total === 'number' && Number.isSafeInteger(total) && total >= 0 ? String(total) : '—';
}

/** Only a verified zero can describe an empty source or a zero-result query. */
export function documentListState(
  state: Pick<State, 'list' | 'filters' | 'stockQueue'>,
): P16DataStateKind | null {
  if (state.list.status === 'error') return 'error';
  if (state.list.status !== 'ready') return 'loading';
  if (state.list.data?.items.length || state.list.data?.paging.total !== 0)
    return null;
  const { q, status, from, to } = state.filters;
  return q.trim() || status !== 'all' || from || to || state.stockQueue
    ? 'no-results'
    : 'empty';
}

/** Display only: preserve unknown source bytes, never infer file pages or data. */
export function documentFileMetadata(mime: string, bytes: number | null | undefined, uploadedAt?:unknown): string {
  const kind = ({'application/pdf':'PDF','image/png':'PNG','image/jpeg':'JPEG','image/webp':'WebP'} as Record<string,string>)[mime] ?? mime;
  const size = typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0
    ? 'Chưa rõ dung lượng'
    : bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  const parts=[kind,size];
  if(uploadedAt!==undefined){
    if(uploadedAt===null||uploadedAt==='')parts.push('Chưa ghi nhận thời gian');
    else {
      let instant=uploadedAt;
      // Legacy attachment timestamps can be civil SQL datetimes. Preserve
      // their supplied wall clock and label it; never pretend it is UTC or
      // the device timezone. The Z suffix below validates the calendar only.
      const civil=typeof uploadedAt==='string'?/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d{1,6})?$/.exec(uploadedAt):null;
      if(civil&&parseDocumentTimestamp(`${civil[1]}-${civil[2]}-${civil[3]}T${civil[4]}${civil[5]??''}Z`).status==='RECORDED'){
        parts.push(`${civil[3]}/${civil[2]}/${civil[1]} ${civil[4]} (giờ máy chủ)`);
        return parts.join(' · ');
      }
      // Normalize explicit SQL offsets without changing their instant.
      const sql=typeof uploadedAt==='string'?/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?)(Z|[+-]\d{2}(?::?\d{2})?)$/.exec(uploadedAt):null;
      if(sql){
        let zone=sql[3];
        if(/^[+-]\d{2}$/.test(zone))zone+=':00';
        else if(/^[+-]\d{4}$/.test(zone))zone=zone.slice(0,3)+':'+zone.slice(3);
        instant=sql[1]+'T'+sql[2]+zone;
      }
      const parsed=parseDocumentTimestamp(instant);
      parts.push(parsed.status==='RECORDED'?formatDocumentTimestamp(parsed,{seconds:true}):'Chưa xác minh thời gian');
    }
  }
  return parts.join(' · ');
}
