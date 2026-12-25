import { apiClient } from '../../api/client';
import { getSession } from '../../auth/session';
import { p09DevReadEnabled, p09RuntimeMatches } from '../../config/p09Release';
import {
  createP06CatalogService,
  type P06Context,
  type P06Event,
} from '../../services/wms/p06Catalog';
import { p09Ensure, type P09Resolved } from '../../services/wms/p09Warranty';

export interface P09ProductPresentation {
  item_id: string;
  serial_number: string | null;
  product_name: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
}

interface CustomerProjection {
  customer_name: string | null;
  customer_phone: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function pickText(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed !== '') return trimmed;
    }
  }
  return null;
}

function unwrapPayload(body: unknown): Record<string, unknown> | undefined {
  const root = asRecord(body);
  if (!root) return undefined;
  return asRecord(root.data) ?? root;
}

function findLatestIssueDocumentId(events: readonly P06Event[]): string | null {
  let chosenId: string | null = null;
  let chosenTime = -Infinity;
  for (const event of events) {
    const isIssue =
      event.source === 'LEDGER' &&
      (event.event_type === 'ISSUE' ||
        (typeof event.signed_quantity === 'number' && event.signed_quantity < 0));
    const doc = event.document;
    if (
      !isIssue ||
      !doc?.id ||
      doc.current_status === 'CANCELLED' ||
      doc.current_status === 'REVERSED'
    ) {
      continue;
    }
    const parsedTime = event.occurred_at ? Date.parse(event.occurred_at) : NaN;
    const rank = Number.isFinite(parsedTime) ? parsedTime : -Infinity;
    if (chosenId === null || rank >= chosenTime) {
      chosenId = doc.id;
      chosenTime = rank;
    }
  }
  return chosenId;
}

export interface P09ProductReadDeps {
  bridge?: Pick<
    ReturnType<typeof createP06CatalogService>,
    'context' | 'detail' | 'timeline'
  >;
  get?: typeof apiClient.get;
}

async function readRecipientByAgencyId(
  agencyId: string,
  get: typeof apiClient.get,
): Promise<CustomerProjection> {
  try {
    const res = await get<unknown>(
      `/api/v1/recipients/${encodeURIComponent(agencyId)}`,
    );
    const data = unwrapPayload(res.data);
    return {
      customer_name: pickText(data?.agency_name, data?.contact_name),
      customer_phone: pickText(data?.phone),
    };
  } catch {
    return { customer_name: null, customer_phone: null };
  }
}

async function resolveCustomerFromOutbound(
  context: P06Context,
  itemId: string,
  bridge: NonNullable<P09ProductReadDeps['bridge']>,
  get: typeof apiClient.get,
): Promise<CustomerProjection> {
  if (!context?.permissions?.ledger || !context.active_warehouse_id) {
    return { customer_name: null, customer_phone: null };
  }
  try {
    const timeline = await bridge.timeline(
      context,
      { type: 'ITEM', id: itemId },
      { source: 'LEDGER', per_page: 25 },
    );
    const issueDocId = findLatestIssueDocumentId(timeline.data);
    if (!issueDocId) {
      return { customer_name: null, customer_phone: null };
    }
    const docRes = await get<unknown>(
      `/api/v1/mini-app/outbound-documents/${encodeURIComponent(issueDocId)}`,
      { query: { warehouse_id: context.active_warehouse_id } },
    );
    const doc = unwrapPayload(docRes.data);
    if (!doc) {
      return { customer_name: null, customer_phone: null };
    }
    const label = asRecord(doc.packing_label);
    let customer_name = pickText(
      doc.recipient_name,
      doc.recipient_name_snapshot,
      label?.recipient_name,
      label?.customer_name,
      doc.customer_name,
    );
    let customer_phone = pickText(
      doc.recipient_contact_phone,
      doc.recipient_phone_snapshot,
      label?.customer_phone,
      label?.phone,
      doc.customer_phone,
    );
    const agencyId = pickText(doc.agency_id);
    if ((!customer_name || !customer_phone) && agencyId) {
      const agency = await readRecipientByAgencyId(agencyId, get);
      customer_name = customer_name ?? agency.customer_name;
      customer_phone = customer_phone ?? agency.customer_phone;
    }
    return { customer_name, customer_phone };
  } catch {
    return { customer_name: null, customer_phone: null };
  }
}

// P09 read bridge retains its own DEV approval and P06 contract/identity parser.
// A compatible BE deployment does not require a new evidence SHA; no write grant.
export const p09CatalogReadBridge = createP06CatalogService(
  apiClient,
  getSession,
  p09DevReadEnabled,
  p09RuntimeMatches,
);
export async function readP09Product(
  resolved: P09Resolved,
  deps?: P09ProductReadDeps,
): Promise<P09ProductPresentation> {
  const bridge = deps?.bridge ?? p09CatalogReadBridge;
  const get = deps?.get ?? apiClient.get.bind(apiClient);
  const context = await bridge.context();
  const response = await bridge.detail(context.data, {
    type: 'ITEM',
    id: resolved.item_id,
  });
  const card = response.data.card;
  p09Ensure(
    card.card_type === 'ITEM' &&
      card.item_id === resolved.item_id &&
      card.sku_id === resolved.sku_id &&
      card.serial_number === resolved.serial_number,
    'P09_PRODUCT_IDENTITY_MISMATCH',
  );

  const resolvedRecord = asRecord(resolved);
  const cardRecord = asRecord(card);
  let customer_name = pickText(
    resolvedRecord?.customer_name,
    cardRecord?.customer_name,
    cardRecord?.recipient_name,
  );
  let customer_phone = pickText(
    resolvedRecord?.customer_phone,
    cardRecord?.customer_phone,
    cardRecord?.recipient_contact_phone,
  );
  if ((!customer_name || !customer_phone) && !resolved.active_warranty_exists) {
    const fallback = await resolveCustomerFromOutbound(
      context.data,
      resolved.item_id,
      bridge,
      get,
    );
    customer_name = customer_name ?? fallback.customer_name;
    customer_phone = customer_phone ?? fallback.customer_phone;
  }

  const trace =
    '[P09_USB_READ] ' +
    JSON.stringify({
      at: new Date().toISOString(),
      path: '/api/v1/mini-app/catalog/items/{id}',
      method: 'GET',
      contract: response.meta.contract,
      requestId: response.meta.request_id,
      envelopeValidated: true,
      identityMatched: true,
      customerProvided: Boolean(customer_name || customer_phone),
    });
  try {
    const hook = (
      globalThis as typeof globalThis & {
        nativeLoggingHook?: (line: string, level: number) => void;
      }
    ).nativeLoggingHook;
    if (hook) hook(trace, 1);
    else console.info(trace);
  } catch {
    /* Evidence must not affect read. */
  }
  return {
    item_id: card.item_id!,
    serial_number: card.serial_number,
    product_name: card.sku_name,
    ...(customer_name ? { customer_name } : {}),
    ...(customer_phone ? { customer_phone } : {}),
  };
}
