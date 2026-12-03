import { useCallback, useEffect, useRef, useState } from 'react';
import { getSession, subscribeSession } from '../../auth/session';
import { notificationDocumentTarget } from '../../app/ownerNavigation';
import { p12TimelineReadOptions } from '../../config/p12TimelineRelease';
import { useLiveRefresh } from '../../sync/useLiveRefresh';
import { canReachNetwork, subscribeConnectivity } from '../../connectivity/connectivity';
import type { NotificationItem } from '../../services/wms/notifications';
import { createP12Service, p12Scope, type Context } from '../documents/p12/service';
import { documentStatusPresentation, type DocumentStatusPresentation } from '../documents/p12/presentation';
import type { Source } from '../documents/p12/contract';

export interface P13RelatedDocument {
  readonly hasTarget: boolean;
  readonly phase: 'loading' | 'ready' | 'unavailable';
  readonly number?: string;
  readonly type?: Source;
  readonly status?: DocumentStatusPresentation;
}
function ownerKey(context: Context | undefined): string {
  try { return JSON.stringify(p12Scope({ ...context, session: getSession() })); }
  catch { return ''; }
}

/** A recipient/event identifies the owner GET; event text never supplies status. */
export function useP13RelatedDocument(
  item: NotificationItem | undefined,
  context: Context | undefined,
) {
  const [session, setSession] = useState(getSession);
  useEffect(() => subscribeSession(setSession), []);
  const contextRef = useRef(context);
  contextRef.current = context;
  const target = notificationDocumentTarget(item?.subject, session?.activeWarehouseId);
  const owner = ownerKey(context);
  const identity = item && target && owner
    ? JSON.stringify([item.id, target.kind, target.id, target.warehouseId, owner])
    : null;
  const selection = useRef<{ identity: string | null; revision: number }>({ identity: null, revision: 0 });
  if (selection.current.identity !== identity) {
    selection.current = { identity, revision: selection.current.revision + 1 };
  }
  const [retryRevision, setRetryRevision] = useState(0);
  const requestKey = identity ? JSON.stringify([identity, selection.current.revision, retryRevision]) : null;
  const keyRef = useRef(requestKey);
  keyRef.current = requestKey;
  const targetRef = useRef(target);
  targetRef.current = target;
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const [stored, setStored] = useState<{ key: string; value: P13RelatedDocument }>();
  const [offline, setOffline] = useState(false);
  const offlineRef = useRef(false);
  useEffect(() => subscribeConnectivity(network => {
    const unavailable = network.type !== 'unknown' && !canReachNetwork(network);
    offlineRef.current = unavailable;
    setOffline(unavailable);
    const key = keyRef.current;
    if (unavailable && key) setStored(previous => ({ key, value: {
      hasTarget: !!targetRef.current, phase: 'unavailable',
      ...(previous?.key === key ? { number: previous.value.number, type: previous.value.type } : {}),
    } }));
  }), []);

  const read = useCallback(async (signal: AbortSignal) => {
    const key = keyRef.current, currentTarget = targetRef.current, scope = ownerRef.current;
    if (!key || !currentTarget || !scope || signal.aborted || offlineRef.current) return;
    const current = () => !signal.aborted && !offlineRef.current && keyRef.current === key &&
      ownerKey(contextRef.current) === scope;
    // Retain only a successful read of this exact recipient/owner during polling.
    // A new selection has a different key and renders loading immediately.
    setStored(previous => previous?.key === key && previous.value.phase === 'ready'
      ? previous : { key, value: { hasTarget: true, phase: 'loading' } });
    try {
      const service = createP12Service(
        () => ({ ...contextRef.current, session: getSession() }),
        p12TimelineReadOptions(),
      );
      const doc = await service.detail(currentTarget.kind, currentTarget.id, signal);
      if (!current()) return;
      if (doc.type !== currentTarget.kind || doc.id !== currentTarget.id ||
        doc.warehouseId !== currentTarget.warehouseId) throw new Error('Related document owner mismatch');
      // P12's warranty owner keeps its canonical code in these detail aliases.
      const number = [doc.number, doc.source.warranty_case_code, doc.source.case_code, doc.source.doc_no]
        .find((value): value is string => typeof value === 'string' && value.trim().length > 0);
      setStored({ key, value: {
        hasTarget: true, phase: 'ready', type: doc.type,
        number: number?.trim(),
        status: documentStatusPresentation(doc),
      } });
    } catch {
      if (current()) setStored({ key, value: { hasTarget: true, phase: 'unavailable' } });
    }
  }, []);
  useLiveRefresh(read, { enabled: requestKey !== null, scopeKey: requestKey ?? '', initialRead: true });
  const relatedDocument: P13RelatedDocument | undefined = !item ? undefined
    : offline ? { hasTarget: !!target, phase: 'unavailable',
      ...(requestKey && stored?.key === requestKey ? { number: stored.value.number, type: stored.value.type } : {}) }
    : requestKey && stored?.key === requestKey ? stored.value
    : { hasTarget: !!target, phase: requestKey ? 'loading' : 'unavailable' };
  const retry = useCallback(() => {
    if (requestKey && keyRef.current === requestKey && ownerKey(contextRef.current) === owner)
      setRetryRevision(n => n + 1);
  }, [requestKey, owner]);
  return { relatedDocument, retryRelatedDocument:
    !offline && requestKey && relatedDocument?.phase === 'unavailable' ? retry : undefined };
}
