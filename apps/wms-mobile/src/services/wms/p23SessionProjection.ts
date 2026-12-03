/** P08 adapter reuses the existing strict P23 decoders on the same owner route. */
import {AppError} from '../../errors/AppError';
import {p23Batch, p23Counts} from './p23Projection';
import {P23_V4_CONTRACT, P23_V4_REVISION, p23V4DetailRoot} from './p23V4Projection';
import {P23_LOOKUP_REVISION, p23R3DetailRoot} from './p23LookupProjection';

export function p23SessionProjection(value: unknown, meta: Record<string, unknown>, id: string,
  warehouse: string, permissions: readonly string[], revision: typeof P23_V4_REVISION | typeof P23_LOOKUP_REVISION) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    meta.p23_contract !== P23_V4_CONTRACT || meta.p23_revision !== revision) {
    throw new AppError({kind: 'parse', code: 'P23_SESSION_REPRESENTATION_INVALID', message: 'Thông tin phiên chưa khớp hợp đồng được yêu cầu.'});
  }
  const p23 = value as Record<string, unknown>;
  const r3 = revision === P23_LOOKUP_REVISION
    ? p23R3DetailRoot(value, meta, id, warehouse, permissions) : undefined;
  const result = r3 ?? p23V4DetailRoot(value, meta, id, warehouse, permissions);
  const counts = p23Counts(p23.counts);
  const batch = r3?.row ?? p23Batch(p23.batch, warehouse, p23.counts);
  if (batch.id !== id) throw new AppError({kind: 'parse', code: 'P23_SESSION_ID_INVALID', message: 'Thông tin phiên không khớp định danh.'});
  return {
    batch: {id, ...(batch.creatorReference ? {creatorReference: batch.creatorReference} : {}),
      number: batch.number, sourceType: batch.sourceType, status: batch.status,
      createdAt: batch.createdAt, startedAt: batch.startedAt, endedAt: batch.endedAt, counts},
    evidence: result.evidence,
    latestEvent: batch.latestEvent,
    latestEventStatus: batch.latestEventStatus,
    events: result.events.map(event => ({...event, id: event.activityId, action: 'SCAN' as string | null, time: event.time ?? null})),
  };
}
