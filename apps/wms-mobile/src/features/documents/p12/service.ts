import {
  apiClient,
  type RequestOptions,
  type ApiResponse,
} from '../../../api/client';
import {
  getActiveSession,
  getSessionGeneration,
  type Session,
} from '../../../auth/session';
import { getCurrentEnvironment } from '../../../config/env';
import { AppError } from '../../../errors/AppError';
import type { CurrentUser } from '../../../services/wms/types';
import { fetchCurrentUser } from '../../../services/wms/queries';
import { parseDocumentTimestamp } from '../../../services/wms/documentTimestamps';
import { BUILD_PROFILE } from '../../../config/buildProfile';
import {
  stockListQuery,
  warrantyQuery,
  evidenceQuery,
  attachmentQuery,
  supplierQuery,
  sourcePath,
  parseStockList,
  parseStockDetail,
  parseWarranty,
  parseScans,
  parseAttachments,
  parseSuppliers,
  parseWarrantyReceipt,
  validateReadTarget,
  requireValue,
  uuid,
  type Source,
  type Scope,
  type Query,
  type Document,
  type Page,
  type File,
  type Receipt,
  type Raw,
} from './contract';
import { mixedQuery, parseMixed, type MixedPage } from './mixed';
import { P12_TIMELINE_CONTRACT, P12_TIMELINE_HEADER } from './timelineHandoff';

export interface Context {
  session?: Session;
  user?: CurrentUser;
}
export function p12CanCreate(type: Source, rights: readonly string[]): boolean {
  return type === 'inbound'
    ? rights.includes('inbound.create') && rights.includes('inbound.scan')
    : type === 'outbound'
    ? (rights.includes('outbound.request.manual_create') ||
        rights.includes('outbound.import')) &&
      rights.includes('outbound.scan')
    : rights.includes('warranty.manage');
}
export interface Journal {
  owner: 'P09';
  requestId: string;
  actorId: string;
  authSessionId: string;
  warehouseId: string;
}
interface Client {
  get<T>(
    path: string,
    options?: Omit<RequestOptions, 'path' | 'method'>,
  ): Promise<ApiResponse<T>>;
}
export function p12Scope(context: Context): Scope {
  const s = context.session,
    u = context.user;
  requireValue(
    s &&
      u &&
      uuid(s.userId) &&
      uuid(s.authSessionId) &&
      uuid(s.activeWarehouseId) &&
      u.id === s.userId &&
      u.auth_session_id === s.authSessionId &&
      u.active_warehouse_id === s.activeWarehouseId &&
      u.warehouse_context?.status === 'READY' &&
      u.available_warehouses?.some(
        w => w.warehouse_id === s.activeWarehouseId && w.status === 'ACTIVE',
      ) &&
      Array.isArray(u.permissions),
    'P12_CONTEXT_REQUIRED',
    'Cần xác nhận lại phiên và kho làm việc.',
  );
  return {
    actorId: s.userId,
    authSessionId: s.authSessionId,
    warehouseId: s.activeWarehouseId,
    rights: [...u.permissions!].sort(),
    generation: getSessionGeneration(),
  };
}
const key = (scope: Scope) => JSON.stringify(scope);
const binaryMimes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
const mimeType = (value: unknown): string =>
  typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
export function createP12Service(
  getContext: () => Context,
  {
    client = apiClient,
    origin = getCurrentEnvironment().apiBaseUrl,
    timeoutMs = 15000,
    timelineContract,
    skipMixedInboundPartnerHydration = false,
    revalidateUser = signal => fetchCurrentUser({ signal }),
  }: {
    client?: Client;
    origin?: string;
    timeoutMs?: number;
    /** Opt-in source candidate. AppShell leaves this unset until release acceptance. */
    timelineContract?: typeof P12_TIMELINE_CONTRACT;
    /** Home's recent rows omit partner/reference fields; other readers retain enrichment. */
    skipMixedInboundPartnerHydration?: boolean;
    revalidateUser?: (signal?: AbortSignal) => Promise<CurrentUser>;
  } = {},
) {
  requireValue(
    timelineContract === undefined || timelineContract === P12_TIMELINE_CONTRACT,
    'P12_TIMELINE_CONTRACT_UNSUPPORTED',
  );
  const scope = () =>
    p12Scope({ ...getContext(), session: getActiveSession() });
  const allowed = (type: Source, extras: string[] = []) => {
    const s = scope();
    requireValue(
      (type === 'warranty'
        ? ['warranty.view', 'warranty.manage']
        : [type + '.view']
      ).some(p => s.rights.includes(p)) &&
        extras.every(p => s.rights.includes(p)),
      'READ_FORBIDDEN',
      'Chưa có quyền đọc nguồn này.',
    );
    return s;
  };
  async function read<T>(
    path: string,
    query: Query,
    parse: (body: unknown, s: Scope, response: ApiResponse<unknown>) => T,
    signal?: AbortSignal,
    binary = false,
    headers?: Record<string, string>,
  ) {
    const s = scope(),
      owner = key(s),
      controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    try {
      return await Promise.race([
        (async () => {
          const r = await client.get<unknown>(path, {
            query,
            p12Read: true,
            signal: controller.signal,
            ...(headers ? { headers } : {}),
            ...(binary ? { responseType: 'blob' as const } : {}),
          });
          requireValue(
            !controller.signal.aborted && key(scope()) === owner,
            'P12_STALE_SCOPE',
            'Phiên hoặc nguồn đã thay đổi.',
          );
          const cache = r.header?.('Cache-Control') ?? '';
          if (cache) {
            requireValue(
              !cache.includes('public') &&
                (cache.includes('private') ||
                  cache.includes('no-store') ||
                  cache.includes('no-cache') ||
                  cache.includes('must-revalidate')),
              'PRIVATE_CACHE_REQUIRED',
              'Bộ nhớ đệm phản hồi không an toàn.',
            );
          }
          if (binary)
            requireValue(
              r.header?.('X-Content-Type-Options')?.trim().toLowerCase() === 'nosniff',
              'INVALID_BINARY_HEADERS',
              'Tiêu đề phản hồi tệp không an toàn.',
            );
          if (!binary)
            requireValue(
              r.header?.('Content-Type')?.split(';')[0] === 'application/json',
              'INVALID_JSON_CONTENT_TYPE',
            );
          if (headers?.[P12_TIMELINE_HEADER])
            requireValue(
              r.header?.('Vary')?.toLowerCase().split(',').some(
                value => value.trim() === P12_TIMELINE_HEADER.toLowerCase(),
              ),
              'P12_TIMELINE_VARY_REQUIRED',
            );
          if (path === '/api/v1/mini-app/documents')
            requireValue(
              r.header?.('X-Content-Type-Options') === 'nosniff' &&
                r
                  .header?.('Vary')
                  ?.toLowerCase()
                  .split(',')
                  .some(v => v.trim() === 'authorization'),
              'MIXED_PRIVATE_HEADERS_REQUIRED',
            );
          const data = parse(r.data, s, r);
          // Narrow DEV evidence requested for this read acceptance. Project only
          // canonical keys/raw document time, never body/query/PII/auth/cursor.
          if (
            !binary &&
            BUILD_PROFILE === 'dev-test' &&
            origin === 'https://khohoanamdev.lptech.info.vn' &&
            (r.data as { meta?: Raw })?.meta?.timestamp_contract ===
              'document-timestamps-v1'
          ) {
            const value = data as {
              items?: Document[];
              id?: string;
              type?: Source;
              createdAt?: string | null;
              rowKey?: string;
              meta?: Raw;
            };
            const rows = Array.isArray(value.items)
              ? value.items
              : value.id
              ? [value]
              : [];
            const observedAt = new Date().toISOString();
            // Android truncates a single log message near 4KB. Bounded chunks
            // retain the complete ordered projection even for a 100-row page.
            for (let offset = 0; offset < Math.max(1, rows.length); offset += 4)
              console.info(
                '[p12:timestamp-read] ' +
                  JSON.stringify({
                    tested_at: observedAt,
                    path,
                    http_status: r.status,
                    request_id:
                      r.header?.('X-Request-ID') ??
                      (r.data as { meta?: Raw })?.meta?.request_id ??
                      null,
                    timestamp_contract:
                      value.meta?.timestamp_contract ??
                      'document-timestamps-v1',
                    cursor_version: value.meta?.cursor_version ?? null,
                    total: value.meta?.total ?? null,
                    returned_count: rows.length,
                    row_offset: offset,
                    rows: rows.slice(offset, offset + 4).map(row => ({
                      uuid: row.id,
                      source: row.type ?? null,
                      row_key: row.rowKey ?? null,
                      raw_created_at: row.createdAt,
                      state:
                        row.createdAt === undefined
                          ? 'MISSING'
                          : row.createdAt === null
                          ? 'NOT_RECORDED'
                          : 'RECORDED',
                    })),
                  }),
              );
          }
          return Object.assign(data as object, {
            responseHeaders: {
              etag: r.header?.('ETag') ?? null,
              cacheControl: cache,
              requestId: r.header?.('X-Request-ID') ?? null,
            },
          }) as T;
        })(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(
              new AppError({
                kind: 'timeout',
                code: 'P12_READ_TIMEOUT',
                message: 'Đọc dữ liệu quá thời gian. Có thể thử đọc lại.',
              }),
            );
          }, timeoutMs);
          controller.signal.addEventListener(
            'abort',
            () =>
              reject(
                new AppError({
                  kind: 'cancelled',
                  message: 'Đã dừng yêu cầu đọc.',
                }),
              ),
            { once: true },
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  const inboundHydrationCache = new Map<
    string,
    {
      partnerSnapshot?: Document['partnerSnapshot'];
      ownerProjection?: Document['ownerProjection'];
      ownerProjectionIssue?: Document['ownerProjectionIssue'];
      partnerReadIssue?: 'READ_UNAVAILABLE';
      sourceReference?: string | null;
      sourceName?: string | null;
      supplierId?: string | null;
    }
  >();
  const supplierDirectoryCache = new Map<string, Promise<Map<string, string>>>();
  const userDisplayNameCache = new Map<string, Promise<string | null>>();
  async function resolveUserDisplayName(
    userId: string,
    capturedScope: string,
    signal?: AbortSignal,
  ): Promise<string | null> {
    if (!uuid(userId)) return null;
    try {
      const s = scope();
      const ctxUser = getContext().user;
      if (userId.toLowerCase() === s.actorId.toLowerCase()) {
        const selfName = (ctxUser?.display_name ?? ctxUser?.name)?.trim();
        if (selfName) return selfName;
      }
      if (!s.rights.includes('iam.user.view')) return null;
    } catch {
      return null;
    }
    const cacheKey = capturedScope + ':' + userId.toLowerCase();
    const existing = userDisplayNameCache.get(cacheKey);
    if (existing) return existing;
    const loader = (async () => {
      try {
        const res = await client.get<Raw>(
          '/api/v1/users/' + encodeURIComponent(userId),
          { signal },
        );
        const rawUser =
          (res.data?.data as Raw | undefined) ?? (res.data as Raw | undefined);
        const name =
          rawUser?.display_name ?? rawUser?.name ?? rawUser?.username;
        return typeof name === 'string' && name.trim() ? name.trim() : null;
      } catch {
        return null;
      }
    })();
    userDisplayNameCache.set(cacheKey, loader);
    const resolved = await loader;
    if (!resolved) userDisplayNameCache.delete(cacheKey);
    return resolved;
  }
  async function enrichDocumentActors(
    doc: Document,
    capturedScope: string,
    signal?: AbortSignal,
  ): Promise<Document> {
    const names: Record<string, string> = {};
    const references: Record<string,string> = {};
    const addName = (id: unknown, name: unknown) => {
      if (uuid(id) && typeof name === 'string' && name.trim()) {
        names[id.toLowerCase()] = name.trim();
      }
    };
    const ownerCreator = doc.ownerProjection?.creator;
    if (ownerCreator) {
      addName(ownerCreator.actor_id, ownerCreator.current_display_name);
      if(uuid(ownerCreator.actor_id)&&ownerCreator.current_display_name?.trim())references[ownerCreator.actor_id.toLowerCase()]=ownerCreator.current_display_name.trim();
    }
    const proofMilestones = (doc.p12?.event_evidence as Raw | undefined)?.milestones as
      | Record<string, Raw | undefined>
      | undefined;
    const proofActorIds:string[]=[];
    if (proofMilestones && typeof proofMilestones === 'object') {
      for (const m of Object.values(proofMilestones)) {
        const actor = m?.actor as Raw | undefined;
        addName(actor?.id ?? actor?.user_id, actor?.name_snapshot ?? actor?.display_name);
        const actorId=actor?.id??actor?.user_id;
        if(uuid(actorId))proofActorIds.push(actorId);
      }
    }
    const sourceCreator = doc.source.creator as Raw | undefined;
    addName(sourceCreator?.user_id ?? doc.source.created_by, sourceCreator?.display_name);

    const neededIds = new Set<string>();
    for(const actorId of proofActorIds)if(!references[actorId.toLowerCase()])neededIds.add(actorId);
    for (const candidate of [
      doc.source.created_by,
      doc.source.submitted_by,
      doc.source.posted_by,
    ]) {
      if (uuid(candidate) && !references[candidate.toLowerCase()]) {
        neededIds.add(candidate);
      }
    }
    const history = Array.isArray(doc.source.status_history)
      ? (doc.source.status_history as Raw[])
      : [];
    for (const item of history) {
      const uid =
        item?.changed_by ?? item?.actor_id ?? (item?.actor as Raw | undefined)?.user_id;
      const inlineName =
        item?.changed_by_name ??
        item?.actor_name ??
        (item?.actor as Raw | undefined)?.display_name;
      addName(uid, inlineName);
      if (uuid(uid) && !references[uid.toLowerCase()]) neededIds.add(uid);
    }

    if (neededIds.size > 0) {
      const entries = await Promise.all(
        [...neededIds].map(async uid => [
          uid.toLowerCase(),
          await resolveUserDisplayName(uid, capturedScope, signal),
        ] as const),
      );
      for (const [k, v] of entries) {
        if (v) { names[k] = v; references[k]=v; }
      }
    }

    if (Object.keys(names).length === 0) return doc;

    let nextSource = doc.source;
    if (
      doc.type === 'warranty' &&
      uuid(doc.source.created_by) &&
      !(typeof sourceCreator?.display_name === 'string' && sourceCreator.display_name.trim())
    ) {
      const creatorName = names[doc.source.created_by.toLowerCase()];
      if (creatorName) {
        nextSource = {
          ...doc.source,
          creator: { user_id: doc.source.created_by, display_name: creatorName },
        };
      }
    }
    return { ...doc, source: nextSource, actorNames: names, actorReferenceNames:references };
  }
  async function loadSupplierDirectory(
    capturedScope: string,
    signal?: AbortSignal,
  ): Promise<Map<string, string>> {
    const existing = supplierDirectoryCache.get(capturedScope);
    if (existing) return existing;
    const loader = (async () => {
      const map = new Map<string, string>();
      try {
        const s = scope();
        if (
          !s.rights.some(p =>
            ['inbound.view', 'inbound.create', 'inbound.scan'].includes(p),
          )
        )
          return map;
        for (const statusFilter of ['ACTIVE', 'INACTIVE'] as const) {
          for (let pageNo = 1; pageNo <= 5; pageNo++) {
            const query = supplierQuery({
              status: statusFilter,
              page: pageNo,
              per_page: 100,
            });
            const res = await read(
              '/api/v1/mini-app/inbound/suppliers',
              query,
              b => parseSuppliers(b, query),
              signal,
            );
            for (const item of res.items) {
              const sid =
                typeof item.id === 'string' ? item.id.toLowerCase() : '';
              const rawName = item.display_name ?? item.name;
              const label =
                typeof rawName === 'string' && rawName.trim()
                  ? rawName.trim()
                  : '';
              if (sid && label && !map.has(sid)) map.set(sid, label);
            }
            if (!res.paging.hasMore) break;
          }
        }
      } catch {
        // Keep supplier lookup best-effort; never fail parent document read.
      }
      return map;
    })();
    supplierDirectoryCache.set(capturedScope, loader);
    return loader;
  }
  async function resolveSupplierSnapshotFromDetail(
    detail: Document,
    capturedScope: string,
    signal?: AbortSignal,
  ): Promise<Document['partnerSnapshot'] | undefined> {
    if (
      detail.partnerSnapshot?.displayName ||
      detail.ownerProjection?.supplier?.name
    ) {
      return detail.partnerSnapshot;
    }
    const rawSupplierId = detail.source?.supplier_id;
    if (typeof rawSupplierId !== 'string' || !uuid(rawSupplierId)) {
      return detail.partnerSnapshot;
    }
    const sid = rawSupplierId.toLowerCase();
    const embedded = detail.source?.supplier as
      | { id?: unknown; display_name?: unknown; name?: unknown }
      | undefined;
    let name =
      typeof embedded?.id === 'string' &&
      embedded.id.toLowerCase() === sid &&
      typeof (embedded.display_name ?? embedded.name) === 'string' &&
      String(embedded.display_name ?? embedded.name).trim()
        ? String(embedded.display_name ?? embedded.name).trim()
        : undefined;
    if (!name) {
      const directory = await loadSupplierDirectory(capturedScope, signal);
      name = directory.get(sid);
    }
    if (!name) return detail.partnerSnapshot;
    return {
      role: 'SUPPLIER',
      displayName: name,
      availability: 'RECORDED',
      documentVersion:
        typeof detail.source?.version === 'number'
          ? detail.source.version
          : null,
      supplier: {
        status: 'SNAPSHOT_RECORDED',
        id: rawSupplierId,
        name,
        name_status: 'SNAPSHOT_RECORDED',
        version: null,
        recorded_at: null,
        source: 'stock_documents.supplier_id',
      },
    };
  }
  /** Resolve missing or ambiguous inbound partners and source references from the same owner document. */
  async function hydrateInboundPartners<T extends {items: Document[]}>(page: T, signal?: AbortSignal): Promise<T> {
    const captured = key(scope());
    const items = [...page.items];
    for (let offset = 0; offset < items.length; offset += 4) {
      await Promise.all(items.slice(offset, offset + 4).map(async (row, index) => {
        if (row.type !== 'inbound' || !row.number) return;
        const partner = row.source.partner as {display_name?: unknown} | undefined;
        const name = partner?.display_name;
        const hasLegacyName = typeof name === 'string' && name.trim() && name.trim() !== row.number;
        const needsPartner =
          !row.ownerProjection &&
          ((!row.partnerSnapshot && !hasLegacyName) ||
            (row.partnerSnapshot?.role === 'SUPPLIER' &&
              row.partnerSnapshot.supplier?.status === 'NOT_RECORDED' &&
              row.partnerSnapshot.displayName === null));
        const needsReference =
          row.partnerSnapshot !== undefined &&
          !row.source.free_text_redacted &&
          row.source.source_reference === undefined &&
          row.source.document_name === undefined &&
          row.source.title === undefined;
        if (!needsPartner && !needsReference) return;
        const versionTag =
          row.source.version ??
          (row.source.queue_projection as { document_version?: unknown } | undefined)
            ?.document_version ??
          row.partnerSnapshot?.documentVersion ??
          '';
        const cacheKey = `${captured}:${row.id}:${String(versionTag)}`;
        const cached = inboundHydrationCache.get(cacheKey);
        if (cached) {
          items[offset + index] = {
            ...row,
            ...(cached.partnerSnapshot ? { partnerSnapshot: cached.partnerSnapshot } : {}),
            ...(cached.ownerProjection
              ? {
                  ownerProjection: cached.ownerProjection,
                  ownerProjectionIssue: cached.ownerProjectionIssue,
                }
              : {}),
            ...(cached.partnerReadIssue ? { partnerReadIssue: cached.partnerReadIssue } : {}),
            source: {
              ...row.source,
              ...(cached.sourceReference !== undefined
                ? { source_reference: cached.sourceReference }
                : {}),
              ...(cached.sourceName !== undefined
                ? { source_name: cached.sourceName }
                : {}),
              ...(cached.supplierId !== undefined
                ? { supplier_id: cached.supplierId }
                : {}),
            },
          };
          return;
        }
        try {
          const detail = await read(sourcePath('inbound', row.id), {},
            (body, s) => parseStockDetail(body, 'inbound', row.id, s.warehouseId, {origin, rights: s.rights}), signal);
          requireValue(detail.id === row.id && detail.warehouseId === row.warehouseId, 'SCOPE_MISMATCH');
          const resolvedPartner = await resolveSupplierSnapshotFromDetail(detail, captured, signal);
          const sourceReference =
            typeof detail.source.source_reference === 'string'
              ? detail.source.source_reference
              : null;
          const sourceName =
            typeof detail.source.source_name === 'string'
              ? detail.source.source_name
              : null;
          const supplierId =
            typeof detail.source.supplier_id === 'string'
              ? detail.source.supplier_id
              : null;
          const patch = {
            ...(resolvedPartner ? { partnerSnapshot: resolvedPartner } : {}),
            ...(detail.ownerProjection
              ? {
                  ownerProjection: detail.ownerProjection,
                  ownerProjectionIssue: detail.ownerProjectionIssue,
                }
              : {}),
            ...(!resolvedPartner && !detail.ownerProjection && needsPartner
              ? { partnerReadIssue: 'READ_UNAVAILABLE' as const }
              : {}),
            sourceReference,
            sourceName,
            supplierId,
          };
          inboundHydrationCache.set(cacheKey, patch);
          items[offset + index] = {
            ...row,
            ...(patch.partnerSnapshot ? { partnerSnapshot: patch.partnerSnapshot } : {}),
            ...(patch.ownerProjection
              ? {
                  ownerProjection: patch.ownerProjection,
                  ownerProjectionIssue: patch.ownerProjectionIssue,
                }
              : {}),
            ...(patch.partnerReadIssue ? { partnerReadIssue: patch.partnerReadIssue } : {}),
            source: {
              ...row.source,
              ...(sourceReference !== null ? { source_reference: sourceReference } : {}),
              ...(sourceName !== null ? { source_name: sourceName } : {}),
              ...(supplierId !== null ? { supplier_id: supplierId } : {}),
            },
          };
        } catch {
          if (needsPartner)
            items[offset + index] = {...row, partnerReadIssue: 'READ_UNAVAILABLE'};
        }
      }));
      requireValue(!signal?.aborted && captured === key(scope()), 'P12_STALE_SCOPE');
    }
    return {...page, items};
  }
  return {
    scope,
    canCreate(type: Source) {
      try {
        return p12CanCreate(type, scope().rights);
      } catch {
        return false;
      }
    },
    async revalidateScope(signal?: AbortSignal) {
      const previous = scope(),
        before = key(previous);
      const nextUser = await revalidateUser(signal);
      requireValue(
        !signal?.aborted && getSessionGeneration() === previous.generation,
        'P12_STALE_SCOPE',
      );
      const next = p12Scope({ session: getActiveSession(), user: nextUser });
      requireValue(
        before === key(next) && before === key(scope()),
        'P12_CONTEXT_REVALIDATE_CHANGED',
        'Phiên, kho hoặc quyền đã thay đổi. Xác nhận lại nguồn trước khi đọc chứng từ.',
      );
      return true;
    },
    scopeKey: () => {
      try {
        return key(scope());
      } catch {
        return '';
      }
    },
    async list(type: Source, input: Query = {}, signal?: AbortSignal) {
      const s = allowed(type),
        q =
          type === 'warranty'
            ? warrantyQuery('list', { warehouse_id: s.warehouseId, ...input })
            : stockListQuery(type, { warehouse_id: s.warehouseId, ...input });
      if (type === 'warranty' && q.search === '') delete q.search;
      requireValue(q.warehouse_id === s.warehouseId, 'SCOPE_MISMATCH');
      const page = await read(
        sourcePath(type),
        q,
        (b, c) => {
          if (type === 'warranty')
            return parseWarranty(b, 'list', null, c, { origin });
          const page = parseStockList(b, type, q, { origin,rights:c.rights });
          requireValue(
            page.items.every(row => row.warehouseId === c.warehouseId),
            'SCOPE_MISMATCH',
          );
          return page;
        },
        signal,
      );
      if (type !== 'inbound') return page;
      const typedPage = page as Page<Document>;
      const rows = [...typedPage.items];
      const captured = key(s);
      await Promise.all(
        rows.map(async (row, index) => {
          if (row.type !== 'inbound' || !uuid(row.source.supplier_id)) return;
          const resolvedPartner = await resolveSupplierSnapshotFromDetail(
            row,
            captured,
            signal,
          );
          if (resolvedPartner && resolvedPartner !== row.partnerSnapshot) {
            rows[index] = { ...row, partnerSnapshot: resolvedPartner };
          }
        }),
      );
      return { ...typedPage, items: rows } as typeof page;
    },
    async mixed(input: Query = {}, signal?: AbortSignal, onBasePage?: (page: MixedPage) => void) {
      const s = scope();
      requireValue(
        s.rights.some(p =>
          [
            'inbound.view',
            'outbound.view',
            'warranty.view',
            'warranty.manage',
          ].includes(p),
        ),
        'READ_FORBIDDEN',
      );
      const q = mixedQuery({ ...input, warehouse_id: s.warehouseId });
      const page = await read(
        '/api/v1/mini-app/documents',
        q,
        (b, c) => parseMixed(b, q, c, origin),
        signal,
      );
      if (onBasePage) {
        requireValue(!signal?.aborted && key(scope()) === key(s), 'P12_STALE_SCOPE');
        onBasePage(page);
      }
      if (skipMixedInboundPartnerHydration === true) {
        requireValue(!signal?.aborted && key(scope()) === key(s), 'P12_STALE_SCOPE');
        return page;
      }
      return hydrateInboundPartners(page, signal);
    },
    detail(type: Source, id: string, signal?: AbortSignal) {
      const s = allowed(type);
      const requestedTimeline = type === 'warranty' ? undefined : timelineContract;
      return read(
        sourcePath(type, id),
        type === 'warranty' || requestedTimeline
          ? { warehouse_id: s.warehouseId }
          : {},
        (b, c) =>
          type === 'warranty'
            ? parseWarranty(b, 'detail', id, c, { origin })
            : parseStockDetail(b, type, id, c.warehouseId, {
                origin,
                rights: c.rights,
                timelineContract: requestedTimeline,
              }),
        signal,
        false,
        requestedTimeline ? { [P12_TIMELINE_HEADER]: requestedTimeline } : undefined,
      ).then(async doc => {
        const captured = key(s);
        let next = doc;
        if (type === 'inbound') {
          const resolvedPartner = await resolveSupplierSnapshotFromDetail(
            next,
            captured,
            signal,
          );
          if (resolvedPartner && resolvedPartner !== next.partnerSnapshot) {
            next = { ...next, partnerSnapshot: resolvedPartner };
          }
        }
        return enrichDocumentActors(next, captured, signal);
      });
    },
    scans(type: Source, id: string, input: Query = {}, signal?: AbortSignal) {
      allowed(type);
      requireValue(
        type !== 'warranty',
        'P09_SCAN_MAPPING_PENDING',
        'Nguồn sản phẩm bảo hành chưa được chốt.',
      );
      const q = evidenceQuery(input);
      return read(
        sourcePath(type, id) + '/scan-entries',
        q,
        b => parseScans(b, type, id, q),
        signal,
      );
    },
    files(type: Source, id: string, input: Query = {}, signal?: AbortSignal) {
      const s = allowed(type, type === 'warranty' ? ['documents.read'] : []),
        q =
          type === 'warranty'
            ? warrantyQuery('attachments', {
                warehouse_id: s.warehouseId,
                ...input,
              })
            : attachmentQuery(input);
      return read(
        sourcePath(type, id) + '/attachments',
        q,
        (b, c) =>
          type === 'warranty'
            ? parseWarranty(b, 'attachments', id, c)
            : parseAttachments(b, type, id, q),
        signal,
      );
    },
    events(id: string, input: Query = {}, signal?: AbortSignal) {
      const s = allowed('warranty'),
        q = warrantyQuery('events', { warehouse_id: s.warehouseId, ...input });
      return read(
        sourcePath('warranty', id) + '/events',
        q,
        (b, c) => parseWarranty(b, 'events', id, c),
        signal,
      );
    },
    suppliers(input: Query = {}, signal?: AbortSignal) {
      const s = scope();
      requireValue(
        s.rights.some(p =>
          ['inbound.view', 'inbound.create', 'inbound.scan'].includes(p),
        ),
        'READ_FORBIDDEN',
      );
      const q = supplierQuery(input);
      return read(
        '/api/v1/mini-app/inbound/suppliers',
        q,
        b => parseSuppliers(b, q),
        signal,
      );
    },
    receipt(journal: Journal, signal?: AbortSignal) {
      const s = allowed('warranty');
      requireValue(
        journal.owner === 'P09' &&
          uuid(journal.requestId) &&
          journal.actorId === s.actorId &&
          journal.authSessionId === s.authSessionId &&
          journal.warehouseId === s.warehouseId,
        'RECEIPT_OWNER_CONTEXT_REQUIRED',
      );
      return read(
        '/api/v1/mini-app/warranty-requests/' + journal.requestId,
        { warehouse_id: s.warehouseId },
        (b, c) => ({
          ...parseWarrantyReceipt(b, journal.requestId, c, { origin }),
          scope: key(c),
        }),
        signal,
      );
    },
    receiptDetail(r: Receipt & { scope: string }, signal?: AbortSignal) {
      const s = allowed('warranty');
      requireValue(
        r.scope === key(s) &&
          r.receipt.state === 'SUCCEEDED' &&
          uuid(r.caseId) &&
          r.caseId === r.receipt.warranty_case_id &&
          r.caseId === r.source.warranty_case_id &&
          r.readTarget,
        'RECEIPT_TARGET_NOT_READY',
      );
      validateReadTarget(r.readTarget, 'warranty', r.caseId, s.warehouseId, {
        origin,
        context: s,
      });
      return this.detail('warranty', r.caseId, signal);
    },
    download(parent: Document, file: File, signal?: AbortSignal) {
      const s = allowed(
          parent.type,
          parent.type === 'warranty'
            ? ['documents.read', 'warranty.pii.view']
            : [],
        ),
        id = file.attachment_id ?? file.id;
      requireValue(
        parent.warehouseId === s.warehouseId &&
          parent.source.deleted_at == null &&
          uuid(id) &&
          file.status === 'ACTIVE' &&
          file.can_download !== false &&
          (parent.type !== 'warranty' || file.can_download === true),
        'FILE_UNAVAILABLE',
      );
      requireValue(
        uuid(parent.id) &&
          parent.p12.identity.id === parent.id &&
          parent.p12.identity.source === parent.type.toUpperCase() &&
          parent.p12.identity.warehouse_id === s.warehouseId &&
          (file.id == null || file.id === id) &&
          (parent.type === 'warranty'
            ? parent.source.warranty_case_id === parent.id &&
              file.warranty_case_id === parent.id &&
              file.document_id == null && file.document_type == null
            : parent.source.id === parent.id &&
              parent.source.doc_type === (parent.type === 'inbound' ? 'receipt' : 'issue') &&
              file.document_id === parent.id &&
              file.document_type === parent.type.toUpperCase() &&
              file.warranty_case_id == null),
        'ATTACHMENT_PARENT_MISMATCH',
      );
      const path = '/api/v1/mini-app/' +
        (parent.type === 'warranty' ? 'warranty' : 'document') +
        '-attachments/' + id + '/download';
      if (file.download_url != null) {
        let validTarget = false;
        try {
          const url = new URL(file.download_url, origin);
          validTarget = url.origin === new URL(origin).origin &&
            !url.username && !url.password && !url.search && !url.hash &&
            url.pathname === path &&
            (file.download_url === path || file.download_url === url.href);
        } catch {
          // A malformed owner URL is not an alternate download endpoint.
        }
        requireValue(validTarget, 'READ_TARGET_MISMATCH');
      }
      const expectedSize = file.file_size_bytes;
      const expectedMime = mimeType(file.content_type);
      const name = file.file_name ?? 'chung-tu';
      return read(
        path,
        {},
        (body, _scope, response) => {
          const blob = body as Blob;
          const mime = mimeType(response.header?.('Content-Type'));
          const bodyMime = mimeType(blob?.type);
          requireValue(
            blob &&
              Number.isSafeInteger(blob.size) &&
              blob.size > 0 &&
              binaryMimes.includes(mime) &&
              (!bodyMime || bodyMime === mime) &&
              (!expectedMime || expectedMime === mime),
            'INVALID_BINARY',
            'Định dạng tài liệu không hợp lệ hoặc không được hỗ trợ.',
          );
          requireValue(
            expectedSize === null ||
              (Number.isSafeInteger(expectedSize) && expectedSize === blob.size),
            'BINARY_SIZE_MISMATCH',
            'Kích thước tài liệu không khớp nguồn đã đọc.',
          );
          return {
            blob,
            name,
            mime,
            scope: key(s),
          };
        },
        signal,
        true,
      );
    },
    normalize(type: Source, row: Document | Raw): Document {
      if ('type' in row) return row as Document;
      const r = row as Raw;
      const createdTimestamp = parseDocumentTimestamp(r.created_at);
      requireValue(
        createdTimestamp.status !== 'INVALID',
        'DOCUMENT_TIMESTAMP_INVALID',
      );
      return {
        type,
        id: r.warranty_case_id as string,
        warehouseId: r.warehouse_id as string,
        ...(Object.hasOwn(r, 'created_at')
          ? { createdAt: r.created_at as string | null }
          : {}),
        createdTimestamp,
        p12: r.p12 as Document['p12'],
        source: r,
      };
    },
  };
}
export type P12Service = ReturnType<typeof createP12Service>;
