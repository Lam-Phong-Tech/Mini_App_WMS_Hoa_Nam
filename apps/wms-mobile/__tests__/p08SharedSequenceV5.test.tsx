import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { P08HistoryScreen } from '../src/features/history/P08HistoryScreen';
import {
  createP08RankCache,
  formatP08HistoryCode,
  resolveMissingP08GlobalRanks,
} from '../src/features/history/p08SequenceIndex';
import { ThemeProvider } from '../src/theme/ThemeProvider';
import { FilterChipRow } from '../src/ui/FilterChipRow';
import type { P08Event, P08HistoryService, P08Source } from '../src/services/wms/p08Types';
import { createP08MockHistory } from '../src/services/wms/p08History';
import type { ReadClient } from '../src/services/wms/readOnlyClient';
import { context, id, meta, summary as baseSummary } from './fixtures/p08Mock';

let tree: renderer.ReactTestRenderer | undefined;
const text = () => JSON.stringify(tree!.toJSON());
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

afterEach(async () => {
  if (tree) {
    await act(async () => {
      tree!.unmount();
    });
    tree = undefined;
  }
});

function makeEvent(params: {
  n: number;
  source: P08Source;
  business: P08Event['business'];
  time: string;
  label: string | null;
  codeId?: string | null;
  parent?: number;
}): P08Event {
  const { n, source, business, time, label, codeId = null, parent = n + 100 } = params;
  const url =
    source === 'DOCUMENT'
      ? `/api/v1/mini-app/${business === 'INBOUND' ? 'inbound' : 'outbound'}-documents/${id(parent)}`
      : source === 'WARRANTY'
      ? `/api/v1/mini-app/warranty-cases/${id(parent)}`
      : source === 'NFC'
      ? `/api/v1/mini-app/nfc-tags/${id(parent)}`
      : null;
  return {
    activityId: `${source}:${id(n)}`,
    recordId: `${source}:${id(parent)}`,
    eventId: id(n),
    source,
    sourceTable: source === 'DOCUMENT' ? 'document_status_history' : source === 'WARRANTY' ? 'warranty_event' : source === 'NFC' ? 'audit_logs' : 'scan_events',
    business,
    status: source === 'NFC' ? 'SUCCESS' : source === 'WARRANTY' ? 'CHECKING' : 'POSTED',
    label,
    action: source === 'SCAN' ? 'SCAN' : source === 'NFC' ? 'ASSIGN_ITEM_NFC' : 'POST',
    time,
    timeStatus: 'SOURCE_TIMESTAMP',
    codeId,
    rawCode: null,
    rawCodePolicy: 'OMITTED_MAY_CONTAIN_PII_OR_SECRETS',
    quantity: null,
    detail: {
      canOpen: url !== null,
      url,
      ownerPermissionRechecked: true,
    },
    attachments: {
      canOpen: source === 'DOCUMENT' || source === 'WARRANTY',
      url: source === 'DOCUMENT' || source === 'WARRANTY' ? `${url}/attachments` : null,
      policy: 'OWNER_ENDPOINT_REAUTHORIZATION_NO_STORAGE_URL',
    },
    isConfirmationReceipt: false,
  };
}

/** Simulates realistic BE date/business filtering on a 30-event warehouse ledger. */
function realisticLedgerService() {
  const ctx = context();
  const ledger: P08Event[] = [
    makeEvent({ n: 1, source: 'SCAN', business: 'SCAN', time: '2026-10-10T10:18:00+07:00', label: null, codeId: 'QR-1' }),
    makeEvent({ n: 2, source: 'DOCUMENT', business: 'INBOUND', time: '2026-10-10T10:15:00+07:00', label: 'PN-0001' }),
    makeEvent({ n: 3, source: 'DOCUMENT', business: 'OUTBOUND', time: '2026-10-10T10:12:00+07:00', label: 'PX-0001' }),
    makeEvent({ n: 4, source: 'WARRANTY', business: 'WARRANTY', time: '2026-10-10T10:10:00+07:00', label: 'BH-0001' }),
    makeEvent({ n: 5, source: 'NFC', business: 'NFC', time: '2026-10-10T10:05:00+07:00', label: null, codeId: 'TAG-001' }),
    makeEvent({ n: 6, source: 'DOCUMENT', business: 'INBOUND', time: '2026-10-10T09:50:00+07:00', label: 'PN-0002' }),
  ];
  // 20 filler events on 2026-10-09 so older records live beyond page 1 of ALL.
  for (let k = 7; k <= 26; k++) {
    ledger.push(
      makeEvent({
        n: k,
        source: k % 2 === 0 ? 'DOCUMENT' : 'SCAN',
        business: k % 2 === 0 ? 'INBOUND' : 'SCAN',
        time: `2026-10-09T${String(23 - (k - 7)).padStart(2, '0')}:00:00+07:00`,
        label: k % 2 === 0 ? `PN-FILL-${k}` : null,
      }),
    );
  }
  // Older events on 2026-10-08: #27 Outbound, #28 Warranty, #29 NFC.
  ledger.push(
    makeEvent({ n: 27, source: 'DOCUMENT', business: 'OUTBOUND', time: '2026-10-08T15:00:00+07:00', label: 'PX-OLD-27' }),
    makeEvent({ n: 28, source: 'WARRANTY', business: 'WARRANTY', time: '2026-10-08T14:00:00+07:00', label: 'BH-OLD-28' }),
    makeEvent({ n: 29, source: 'NFC', business: 'NFC', time: '2026-10-08T11:00:00+07:00', label: null, codeId: 'TAG-OLD-29' }),
  );

  const client: ReadClient = {
    async get<T>(path: string) {
      const url = new URL('https://mock.invalid' + path);
      const business = url.searchParams.get('business') || 'ALL';
      const dateMode = url.searchParams.get('date_mode') || 'ALL';
      const date = url.searchParams.get('date');
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');

      const filtered = ledger.filter(ev => {
        if (business !== 'ALL' && ev.business !== business) return false;
        const day = ev.time!.slice(0, 10);
        if (dateMode === 'DATE') return day === date;
        if (dateMode === 'RANGE') return day >= from! && day <= to!;
        return true;
      });

      const m: any = meta(!url.pathname.endsWith('/summary'));
      m.total = filtered.length;
      m.dateMode = dateMode;
      m.limit = Number(url.searchParams.get('limit') || 20);
      m.asOf = '2026-10-10T10:30:00+07:00';

      if (url.pathname.endsWith('/summary')) {
        return {
          status: 200,
          data: {
            success: true,
            data: { ...baseSummary(), grandTotal: filtered.length, availableTotal: filtered.length },
            meta: m,
          } as T,
        };
      }
      if (/\/records\//.test(url.pathname)) {
        const selectedId = url.pathname.includes('activityId=') ? null : url.searchParams.get('activityId');
        const found = ledger.find(e => e.activityId === selectedId) ?? ledger[0];
        return {
          status: 200,
          data: {
            success: true,
            data: { recordId: found.recordId, selectedActivity: found, events: [found] },
            meta: { ...m, total: 1 },
          } as T,
        };
      }
      const limit = Number(url.searchParams.get('limit') || 20);
      m.hasMore = false;
      m.nextCursor = null;
      return {
        status: 200,
        data: { success: true, data: filtered.slice(0, limit), meta: m } as T,
      };
    },
  };

  return {
    ctx,
    ledger,
    api: createP08MockHistory(() => ctx, client) as P08HistoryService,
  };
}

describe('P08 shared global LS-xxxx numbering across tabs', () => {
  it('resolves exact global ranks via date buckets even for rows far beyond page 1', async () => {
    const { api, ledger } = realisticLedgerService();
    const cache = createP08RankCache('scope-1', 'ALL');
    const olderNfc = ledger.find(e => e.codeId === 'TAG-OLD-29')!;
    const olderWarranty = ledger.find(e => e.label === 'BH-OLD-28')!;

    await resolveMissingP08GlobalRanks({
      rows: [olderWarranty, olderNfc],
      cache,
      api,
      timezone: 'Asia/Ho_Chi_Minh',
      asOf: '2026-10-10T10:30:00+07:00',
    });

    expect(cache.ranks.get(olderWarranty.activityId)).toBe(28);
    expect(formatP08HistoryCode(cache.ranks.get(olderWarranty.activityId)!)).toBe('LS-0028');
    expect(cache.ranks.get(olderNfc.activityId)).toBe(29);
    expect(formatP08HistoryCode(cache.ranks.get(olderNfc.activityId)!)).toBe('LS-0029');
  });

  it('keeps master Tất cả LS-xxxx codes unchanged when switching to Nhập kho, Xuất kho, Bảo hành, NFC', async () => {
    const { ctx, api } = realisticLedgerService();

    await act(async () => {
      tree = renderer.create(
        <ThemeProvider>
          <P08HistoryScreen
            context={ctx}
            service={api}
            onBack={() => {}}
            onOpenDocument={() => {}}
          />
        </ThemeProvider>,
      );
      await flush();
    });

    // In Tất cả: PN-0001 is #2 (LS-0002), PX-0001 is #3 (LS-0003), BH-0001 is #4 (LS-0004), NFC TAG-001 is #5 (LS-0005), PN-0002 is #6 (LS-0006).
    const allText = text();
    expect(allText).toContain('LS-0001');
    expect(allText).toContain('LS-0002');
    expect(allText).toContain('LS-0006');

    const selectTab = async (key: string) => {
      await act(async () => {
        const chipRow = tree!.root
          .findAllByType(FilterChipRow)
          .find(row => row.props.chips[0].key === 'ALL')!;
        chipRow.props.onSelect(key);
        await flush();
      });
    };

    // Switch to Nhập kho -> must show LS-0002 & LS-0006, NOT LS-0001!
    await selectTab('INBOUND');
    const inboundText = text();
    expect(inboundText).toContain('LS-0002');
    expect(inboundText).toContain('LS-0006');
    expect(inboundText).not.toContain('LS-0001');

    // Switch to Xuất kho -> newest is LS-0003, older on 2026-10-08 resolves to LS-0027 (never LS-0001 / LS-0002).
    await selectTab('OUTBOUND');
    const outboundText = text();
    expect(outboundText).toContain('LS-0003');
    expect(outboundText).toContain('LS-0027');
    expect(outboundText).not.toContain('LS-0001');

    // Switch to Bảo hành -> LS-0004 & LS-0028 (never LS-0001 / LS-0002).
    await selectTab('WARRANTY');
    const warrantyText = text();
    expect(warrantyText).toContain('LS-0004');
    expect(warrantyText).toContain('LS-0028');
    expect(warrantyText).not.toContain('LS-0001');

    // Switch to NFC -> LS-0005 & LS-0029 (never LS-0001 / LS-0002).
    await selectTab('NFC');
    const nfcText = text();
    expect(nfcText).toContain('LS-0005');
    expect(nfcText).toContain('LS-0029');
    expect(nfcText).not.toContain('LS-0001');

    // Clicking an item (e.g. LS-0005) shows matching LS-0005 in S02 Chi tiết lịch sử.
    await act(async () => {
      const detailBtn = tree!.root.findAll(
        n => n.props.accessibilityLabel === 'Xem chi tiết' && typeof n.props.onPress === 'function',
      )[0];
      detailBtn.props.onPress();
      await flush();
    });
    expect(text()).toContain('Chi tiết lịch sử');
    expect(text()).toContain('LS-0005');
  });
});
