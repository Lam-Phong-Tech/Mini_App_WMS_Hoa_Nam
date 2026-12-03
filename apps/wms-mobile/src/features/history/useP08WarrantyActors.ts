import {useEffect, useState} from 'react';
import {captureSessionScope, isSessionScopeCurrent} from '../../auth/session';
import {p08ContextKey, p08Identity} from '../../services/wms/p08History';
import type {P08Context, P08Detail} from '../../services/wms/p08Types';
import type {P09Event, createP09Service} from '../../services/wms/p09Warranty';
import {parseVietnamTimestamp} from '../../time/vietnamTime';

type Reader = Pick<ReturnType<typeof createP09Service>, 'events'>;
type Labels = Readonly<Record<string, string>>;
const EMPTY: Labels = Object.freeze({});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function warrantyOwner(detail: P08Detail | undefined): string | undefined {
  if (!detail) return;
  try {
    const id = p08Identity(detail.recordId);
    if (id.source !== 'WARRANTY') return;
    const candidates = [...detail.events, ...(detail.selectedActivity ? [detail.selectedActivity] : [])];
    if (candidates.some(e => e.recordId === detail.recordId && e.source === 'WARRANTY' &&
      e.sourceTable === 'warranty_event' && e.detail.canOpen &&
      e.detail.ownerPermissionRechecked === true &&
      e.detail.url === '/api/v1/mini-app/warranty-cases/' + id.uuid)) return id.uuid;
  } catch { /* Optional owner labels never invalidate the original history. */ }
}

/** Join an actor only to the exact persisted event, never to the case creator/viewer. */
export function p08WarrantyActorLabels(detail: P08Detail, events: readonly P09Event[]): Labels {
  const owner = warrantyOwner(detail);
  if (!owner) return EMPTY;
  const labels: Record<string, string> = {};
  for (const e of [...detail.events, ...(detail.selectedActivity ? [detail.selectedActivity] : [])]) {
    if (e.source !== 'WARRANTY' || e.sourceTable !== 'warranty_event' || e.recordId !== detail.recordId) continue;
    const matches = events.filter(row => row.event_id === e.eventId && row.warranty_case_id === owner);
    if (matches.length !== 1) continue;
    const row = matches[0], actor = row.actor;
    const historyTime = parseVietnamTimestamp(e.time), ownerTime = parseVietnamTimestamp(row.event_at);
    if (historyTime.status !== 'RECORDED' || ownerTime.status !== 'RECORDED' ||
      historyTime.epochMs !== ownerTime.epochMs || !uuid.test(actor?.user_id ?? '') ||
      actor.user_id_source !== 'warranty_event.created_by' ||
      actor.display_name_status !== 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT' ||
      actor.display_name_source !== 'app_user.display_name' ||
      typeof actor.display_name !== 'string' || !actor.display_name.trim()) continue;
    labels[e.activityId] = actor.display_name.trim() + ' (tên hiện tại)';
  }
  return labels;
}

/** One optional page for the open detail. Lists do not trigger owner requests. */
export function useP08WarrantyActors(reader: Reader, detail: P08Detail | undefined, context: P08Context) {
  const owner = warrantyOwner(detail), key = p08ContextKey(context);
  const [state, setState] = useState<{detail?: P08Detail; key: string; labels: Labels;
    family?: ReturnType<typeof captureSessionScope>}>({key: '', labels: EMPTY});
  useEffect(() => {
    let alive = true;
    const captured = captureSessionScope();
    setState({detail, key, labels: EMPTY, family: captured});
    const bound = captured.userId === context.session?.userId &&
      captured.authSessionId === context.session?.authSessionId &&
      captured.warehouseId === context.session?.activeWarehouseId;
    if (detail && owner && key && bound && isSessionScopeCurrent(captured)) {
      reader.events(owner, {sort: 'event_at_desc', per_page: 20}).then(result => {
        if (alive && isSessionScopeCurrent(captured))
          setState({detail, key, labels: p08WarrantyActorLabels(detail, result.items), family: captured});
      }).catch(() => { /* Keep verified history visible when optional labels are unavailable. */ });
    }
    return () => { alive = false; };
  }, [reader, detail, owner, key]);
  return state.detail === detail && state.key === key && state.family &&
    isSessionScopeCurrent(state.family) ? state.labels : EMPTY;
}
