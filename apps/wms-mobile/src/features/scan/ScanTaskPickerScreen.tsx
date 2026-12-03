/** P03.S01: four locked routes; READY and an ACTIVE profile gate writes. */
import React, { useEffect, useRef, useState } from 'react';
import {
  getP03Context,
  p03Scope,
  type P03Context,
  type P03Operation,
  type P03Scope,
} from '../../services/wms/p03Drafts';
import {
  MAX_ACTIVE_P03_DRAFTS,
  p03DraftLimitMessage,
  readActiveP03Drafts,
  type P03ActiveDraftSummary,
} from '../../services/wms/p03DraftPolicy';
import { fetchHomeWarehouse } from '../../services/wms/home';
import { messageForUser, toAppError } from '../../errors/AppError';
import { P03Surface, type P03Choice } from './P03Dialog';
export type ScanTaskChoice = P03Choice;
export interface ScanTaskPickerScreenProps {
  onSelect: (choice: ScanTaskChoice) => void;
  onStartNewDraft?: (choice: 'inbound' | 'outbound') => void;
  onResumeDraft?: (draft: P03ActiveDraftSummary) => void;
  onHome: () => void;
  onLookupNfc: () => void;
  onSelectTab?: (key: string) => void;
  onConfirmSession?: () => void;
  draftOverviewLoader?: (
    scope: P03Scope,
  ) => Promise<{
    limit?: number;
    total: number;
    items: readonly P03ActiveDraftSummary[];
  }>;
}
export function ScanTaskPickerScreen({
  onSelect,
  onStartNewDraft,
  onResumeDraft,
  onHome,
  onConfirmSession,
  draftOverviewLoader,
}: ScanTaskPickerScreenProps): React.ReactElement {
  const [context, setContext] = useState<P03Context>(),
    [profile, setProfile] = useState<string>(),
    [error, setError] = useState<string>(),
    [draftNotice, setDraftNotice] = useState<string>(),
    [activeDrafts, setActiveDrafts] = useState<readonly P03ActiveDraftSummary[]>(
      [],
    ),
    [draftTotal, setDraftTotal] = useState(0),
    [draftLimit, setDraftLimit] = useState(MAX_ACTIVE_P03_DRAFTS);
  const routed = useRef(false);
  const [revision, setRevision] = useState(0),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setContext(undefined);
    setProfile(undefined);
    setError(undefined);
    setDraftNotice(undefined);
    setActiveDrafts([]);
    setDraftTotal(0);
    setDraftLimit(MAX_ACTIVE_P03_DRAFTS);
    setLoading(true);
    routed.current = false;
    getP03Context()
      .then(async value => {
        if (!active) return;
        setContext(value);
        if (
          value.warehouse_context.status === 'READY' &&
          value.active_warehouse_id &&
          value.warehouse_profile.allowed
        ) {
          const warehouse = await fetchHomeWarehouse(value.active_warehouse_id);
          if (!active) return;
          setProfile(warehouse.status);
          if (warehouse.status === 'ACTIVE') {
            const safeScope =
              typeof p03Scope === 'function'
                ? (() => {
                    try {
                      return p03Scope();
                    } catch {
                      return undefined;
                    }
                  })()
                : undefined;
            const contextActor = (value as { actor_id?: unknown }).actor_id;
            const draftScope: P03Scope | undefined =
              safeScope ??
              (typeof contextActor === 'string' && value.active_warehouse_id
                ? {
                    actorId: contextActor,
                    authSessionId: value.auth_session_id,
                    warehouseId: value.active_warehouse_id,
                  }
                : draftOverviewLoader
                ? {
                    actorId: '',
                    authSessionId: value.auth_session_id ?? '',
                    warehouseId: value.active_warehouse_id,
                  }
                : undefined);
            if (draftScope) {
              try {
                const overview = draftOverviewLoader
                  ? await draftOverviewLoader(draftScope)
                  : await readActiveP03Drafts(draftScope);
                if (active) {
                  setActiveDrafts(overview.items);
                  setDraftTotal(Math.max(overview.total, overview.items.length));
                  if (typeof overview.limit === 'number' && overview.limit > 0) {
                    setDraftLimit(overview.limit);
                  }
                }
              } catch {
                // Active draft listing is advisory; keep scanner picker usable if list fails.
              }
            }
          }
        }
      })
      .catch(e => {
        if (active) setError(messageForUser(toAppError(e)));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision, draftOverviewLoader]);
  const operationFor = (choice: P03Choice): P03Operation | undefined =>
    choice === 'inbound'
      ? 'INBOUND'
      : choice === 'outbound'
      ? 'OUTBOUND'
      : choice === 'warranty'
      ? 'WARRANTY'
      : undefined;
  const canChoose = (choice: P03Choice) => {
    const op = operationFor(choice);
    return (
      !op ||
      (context?.warehouse_context.status === 'READY' &&
        profile === 'ACTIVE' &&
        context.permissions[op]?.save === true)
    );
  };
  const stopped =
    profile === 'INACTIVE' ||
    context?.warehouse_context.error_code === 'WAREHOUSE_INACTIVE';
  return (
    <P03Surface
      panel={stopped ? 'S03' : 'S01'}
      onBack={onHome}
      activeDrafts={stopped ? undefined : activeDrafts}
      draftLimit={draftLimit}
      onResumeDraft={
        onResumeDraft && !stopped
          ? draft => {
              if (routed.current) return;
              setDraftNotice(undefined);
              routed.current = true;
              onResumeDraft(draft);
            }
          : undefined
      }
      message={
        draftNotice ??
        error ??
        (context?.warehouse_context.status === 'REQUIRED'
          ? 'Cần xác nhận lại phiên và kho trước khi thao tác.'
          : undefined)
      }
      actions={
        stopped
          ? [{ label: 'Về Trang chủ', kind: 'primary', onPress: onHome }]
          : !loading && (error || context?.warehouse_context.status !== 'READY')
          ? [
              {
                label: 'Đọc lại phiên và kho',
                onPress: () => setRevision(value => value + 1),
              },
              ...(onConfirmSession
                ? [{ label: 'Xác nhận phiên', onPress: onConfirmSession }]
                : []),
            ]
          : undefined
      }
      onChoose={choice => {
        if (routed.current || !canChoose(choice)) return;
        if (
          (choice === 'inbound' || choice === 'outbound') &&
          draftTotal >= draftLimit
        ) {
          setDraftNotice(p03DraftLimitMessage(draftLimit));
          return;
        }
        setDraftNotice(undefined);
        routed.current = true;
        if (
          (choice === 'inbound' || choice === 'outbound') &&
          draftTotal > 0 &&
          onStartNewDraft
        ) {
          onStartNewDraft(choice);
          return;
        }
        onSelect(choice);
      }}
      disabledChoices={(['inbound', 'outbound', 'warranty'] as const).filter(
        choice => !canChoose(choice),
      )}
    />
  );
}
