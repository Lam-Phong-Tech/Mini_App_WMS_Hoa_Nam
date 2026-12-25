import type { P12Service } from '../documents/p12/service';
import { requireValue, uuid, type Document, type Page, type Scan } from '../documents/p12/contract';
import { productGroups } from '../documents/p12/products';
import { ownerProjectionPresentation } from '../documents/p12/ownerProjection';
import type { WebQueueRow } from '../../services/wms/p13WebQueue';

export type P13OwnerService = Pick<P12Service, 'detail' | 'scans' | 'scopeKey'>;
export interface P13HandoffOwner {
  document: Document;
  lineCount: number | null;
  creator: string | null;
  creatorNote: string | null;
  products?: ReturnType<typeof productGroups>;
  productsUnavailable?: boolean;
  metadataReference?: 'PUBLISHED_CURRENT_VERSION' | 'CURRENT_DOCUMENT_REFERENCE';
  metadataDocumentVersion?: number;
}

const currentVersion = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
/** An optional published pin; submission version is never a current-version fallback. */
export function p13QueueMetadataVersion(row: WebQueueRow): number | null {
  const projected = row.projection?.available ? row.projection.version : null;
  const current = row.handoff.supplied ? row.handoff.value.current?.currentVersion : null;
  if (currentVersion(projected) && currentVersion(current) && projected !== current) return null;
  return currentVersion(current) ? current : currentVersion(projected) ? projected : null;
}

/** List supplementation is one owner detail read, never scan/product pagination. */
export function readP13QueueRowOwner(service: P13OwnerService, row: WebQueueRow, signal: AbortSignal): Promise<P13HandoffOwner> {
  const version = p13QueueMetadataVersion(row);
  const projected = row.projection?.available ? row.projection.version : null;
  const published = row.handoff.supplied ? row.handoff.value.current?.currentVersion : null;
  requireValue([projected, published].every(v => v == null || currentVersion(v)) &&
    !(currentVersion(projected) && currentVersion(published) && projected !== published), 'P13_OWNER_VERSION_UNVERIFIED');
  requireValue(row.status.supplied, 'P13_OWNER_STATUS_UNVERIFIED');
  return readP13HandoffOwner(service, row, signal, {metadataOnly: true,
    expectedVersion: version ?? undefined, currentDocumentReference: version === null});
}

/** Separate, permission-filtered directory reference; never a creator snapshot. */
export function p13CreatorDirectoryReference(row: WebQueueRow, owner?: P13HandoffOwner): string | null {
  const document = owner?.document, projection = document?.ownerProjection;
  if (!document || !projection || document.source.free_text_redacted ||
    document.id !== row.target.id || document.type !== row.target.kind ||
    document.warehouseId !== row.target.warehouseId ||
    projection.document_id !== document.id || projection.warehouse_id !== document.warehouseId ||
    projection.source !== document.type.toUpperCase()) return null;
  const creator = projection.creator;
  if (!uuid(creator.actor_id) || creator.actor_id !== document.source.created_by ||
    creator.source !== 'stock_documents.created_by' ||
    creator.current_display_name_status !== 'CURRENT_DIRECTORY_LABEL_NOT_HISTORICAL_SNAPSHOT' ||
    creator.current_display_name_source !== 'app_user.display_name' ||
    typeof creator.current_display_name !== 'string' || !creator.current_display_name.trim()) return null;
  // A fresh queue denial or recorded snapshot cannot be bypassed by an older owner projection.
  for (const snapshot of [row.projection, document.queueProjection]) {
    if (snapshot?.available && (snapshot.creator.id !== creator.actor_id || snapshot.creator.name.supplied ||
      snapshot.creator.name.status !== 'NOT_RECORDED')) return null;
  }
  return creator.current_display_name;
}

/** Supplement the handoff with the existing owner reads, keeping the queue's
 * canonical handoff/status axis intact. No write or current-directory lookup. */
export async function readP13HandoffOwner(service: P13OwnerService, row: WebQueueRow, signal: AbortSignal, options: {metadataOnly?: boolean; expectedVersion?: number; currentDocumentReference?: boolean} = {}): Promise<P13HandoffOwner> {
  const captured = service.scopeKey();
  const current = () => requireValue(!signal.aborted && captured === service.scopeKey(), 'P13_OWNER_SCOPE_CHANGED');
  current();
  const document = await service.detail(row.target.kind, row.target.id, signal);
  current();
  requireValue(document.id === row.target.id && document.type === row.target.kind && document.warehouseId === row.target.warehouseId, 'P13_OWNER_TARGET_MISMATCH');
  if (options.metadataOnly) {
    requireValue(currentVersion(document.source.version) &&
      (options.expectedVersion === undefined || document.source.version === options.expectedVersion) &&
      (!document.queueProjection?.available || document.queueProjection.version === document.source.version) &&
      row.status.supplied && document.rawStatus === row.status.value, 'P13_OWNER_VERSION_CHANGED');
  }
  const lines = document.source.lines;
  const knownLines = Array.isArray(lines) && lines.every(line => line && typeof line === 'object' && uuid(line.id)) && new Set(lines.map(line => line.id)).size === lines.length;
  const presentation = ownerProjectionPresentation(document);
  const result: P13HandoffOwner = {
    document,
    lineCount: document.queueProjection?.available ? document.queueProjection.lineCount : knownLines ? lines.length : null,
    creator: document.source.free_text_redacted ? 'Thông tin được bảo vệ theo quyền' : typeof presentation.creator === 'string' ? presentation.creator : null,
    creatorNote: presentation.creatorNote,
    ...(options.metadataOnly ? {
      metadataReference: options.currentDocumentReference ? 'CURRENT_DOCUMENT_REFERENCE' as const : 'PUBLISHED_CURRENT_VERSION' as const,
      metadataDocumentVersion: document.source.version as number,
    } : {}),
  };
  if (options.metadataOnly) return result;
  try {
    let page = await service.scans(row.target.kind, row.target.id, { status: 'ACTIVE', page: 1, per_page: 200 }, signal) as Page<Scan>;
    current();
    // The handoff is a bounded preview. Larger evidence sets remain available
    // through the existing document link instead of an unbounded read loop.
    let pages = 1;
    while (pages < 5 && typeof page.paging.page === 'number' && typeof page.paging.lastPage === 'number' && page.paging.page < page.paging.lastPage) {
      const next = await service.scans(row.target.kind, row.target.id, { status: 'ACTIVE', page: page.paging.page + 1, per_page: 200 }, signal) as Page<Scan>;
      current();
      requireValue(next.paging.total === page.paging.total && next.paging.page === page.paging.page + 1 && !next.items.some(item => page.items.some(old => old.id === item.id)), 'P13_OWNER_PRODUCTS_CHANGED');
      page = { ...next, items: [...page.items, ...next.items] };
      pages++;
    }
    result.products = productGroups(page);
  } catch {
    current();
    result.productsUnavailable = true;
  }
  return result;
}
