import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { resetHardwareBackForTest } from '../src/app/useHardwareBack';
import { recordServerTime, resetServerClock } from '../src/auth/serverClock';
import { clearSession, setSession } from '../src/auth/session';
import {
  DEFAULT_P06_HISTORY_FILTER,
  filterP06TimelineEvents,
  p06PresetRange,
} from '../src/features/lookup/P06HistoryFilterDialog';
import { P06LookupScreen } from '../src/features/lookup/P06LookupScreen';
import { P06EventRow } from '../src/features/lookup/P06Presentation';
import {
  p06Identity,
  p06ScopeKey,
  type P06Event,
} from '../src/services/wms/p06Catalog';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { Button } from '../src/ui/Button';
import { Dialog } from '../src/ui/Dialog';
import { Sheet } from '../src/ui/Sheet';
import { p06MockHarness } from '../src/web/p06ReviewFixtures';

const flush = () =>
  act(async () => {
    await Promise.resolve();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  });

function collectText(value: unknown, seen = new Set<object>()): string {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return '';
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(item => collectText(item, seen)).join(' ');
  }
  if (typeof value === 'object') {
    if (seen.has(value)) return '';
    seen.add(value);
    const obj = value as {
      children?: unknown;
      props?: { children?: unknown; label?: unknown; title?: unknown };
    };
    const parts: string[] = [];
    if (obj.props?.label !== undefined) {
      parts.push(collectText(obj.props.label, seen));
    }
    if (obj.props?.title !== undefined) {
      parts.push(collectText(obj.props.title, seen));
    }
    if (obj.children !== undefined) {
      parts.push(collectText(obj.children, seen));
    }
    if (obj.props?.children !== undefined) {
      parts.push(collectText(obj.props.children, seen));
    }
    return parts.filter(Boolean).join(' ');
  }
  return '';
}

function textOf(node: Renderer.ReactTestInstance | null | undefined): string {
  if (!node) return '';
  return collectText(node);
}

describe('TC_UAT_11 & TC_UAT_12: P06 lookup & history filter parity', () => {
  let tree: Renderer.ReactTestRenderer | undefined;

  beforeEach(() => {
    setAppStorageForTesting(createStorage(createMemoryBackend()));
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree!.unmount();
      });
      tree = undefined;
    }
    resetHardwareBackForTest();
    resetServerClock();
    clearSession();
  });

  it('TC_UAT_11: tapping search filter opens centered "Thông báo tra cứu" dialog without criteria sheet', async () => {
    const h = p06MockHarness();
    const session = h.readSession()!;
    setSession(session);

    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P06LookupScreen
            service={h.service}
            onHome={jest.fn()}
            initialViewState={{
              scopeKey: p06ScopeKey(session),
              query: '',
              mode: 'keyword',
              category: 'PRODUCT',
              status: 'ACTIVE',
              panel: 1,
              source: 'ALL',
              scroll: { 1: 0, 2: 0, 3: 0, 4: 0 },
            }}
          />
        </AppProviders>,
      );
    });
    await flush();

    const filterBtn = tree!.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Bộ lọc tra cứu' &&
        typeof n.props.onPress === 'function',
    )[0];
    expect(filterBtn).toBeDefined();

    await act(async () => {
      filterBtn.props.onPress();
    });

    const visibleDialogs = tree!.root
      .findAllByType(Dialog)
      .filter(d => d.props.visible);
    expect(visibleDialogs).toHaveLength(1);
    expect(visibleDialogs[0].props).toMatchObject({
      visible: true,
      title: 'Thông báo tra cứu',
      showCloseButton: false,
    });

    const visibleSheets = tree!.root
      .findAllByType(Sheet)
      .filter(s => s.props.visible);
    expect(visibleSheets).toHaveLength(0);

    const dialogRendered = textOf(visibleDialogs[0]);
    expect(dialogRendered).toContain(
      'Bộ lọc nâng cao chưa có tiêu chí được duyệt. Bạn có thể tìm theo mã, tên, SKU, Serial và chọn loại danh mục.',
    );
    expect(dialogRendered).not.toContain('Bộ lọc tra cứu');
    expect(dialogRendered).not.toContain('Tìm theo');
    expect(dialogRendered).not.toContain('Trạng thái SKU');
    expect(dialogRendered).not.toContain('Áp dụng bộ lọc');

    const okBtn = visibleDialogs[0]
      .findAllByType(Button)
      .find(b => b.props.label === 'Đã hiểu');
    expect(okBtn).toBeDefined();

    await act(async () => {
      okBtn!.props.onPress();
    });
    expect(
      tree!.root.findAllByType(Dialog).filter(d => d.props.visible),
    ).toHaveLength(0);
  });

  it('TC_UAT_12: history filter shows unclipped SKU code, stacked date inputs, serverNow presets, calendar picker, and real filtering', async () => {
    recordServerTime('2026-11-12T04:00:00Z');
    const h = p06MockHarness();
    h.cards[0].sku_code = 'D213201';
    const e0 = {
      ...h.events[0],
      occurred_at: '2026-11-12T02:30:00Z',
    };
    const e1 = {
      ...h.events[1],
      occurred_at: '2026-11-12T01:30:00Z',
    };
    const e2 = {
      ...h.events[2],
      occurred_at: '2026-10-10T05:00:00Z',
    };
    const e3 = {
      ...h.events[3],
      occurred_at: '2026-11-11T08:00:00Z',
    };
    h.events.splice(0, h.events.length, e0, e1, e2, e3);

    const session = h.readSession()!;
    setSession(session);

    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P06LookupScreen
            service={h.service}
            onHome={jest.fn()}
            initialViewState={{
              scopeKey: p06ScopeKey(session),
              query: '',
              mode: 'keyword',
              category: 'PRODUCT',
              status: 'ACTIVE',
              panel: 4,
              identity: p06Identity(h.cards[0]),
              source: 'ALL',
              scroll: { 1: 0, 2: 0, 3: 0, 4: 0 },
            }}
          />
        </AppProviders>,
      );
    });
    for (let i = 0; i < 6; i++) {
      await flush();
    }

    expect(tree!.root.findAllByType(P06EventRow)).toHaveLength(4);

    const openBtn = tree!.root.findAll(
      n =>
        typeof n.props.onPress === 'function' &&
        textOf(n).includes('Bộ lọc lịch sử'),
    )[0];
    await act(async () => {
      openBtn.props.onPress();
    });

    const dialog = tree!.root
      .findAllByType(Dialog)
      .find(d => d.props.visible)!;
    expect(dialog).toBeDefined();
    expect(dialog.props.title).toBe('Bộ lọc lịch sử giao dịch');
    expect(dialog.props.showCloseButton).toBe(true);
    expect(collectText(dialog.props.headerAccessory)).toContain('D213201');
    expect(collectText(dialog.props.headerAccessory)).not.toContain(
      'HN12345',
    );

    const dialogText = textOf(dialog);
    expect(dialogText).not.toContain('07/11/2026');
    expect(dialogText).not.toContain('Từ: ');
    expect(dialogText).not.toContain('Đến: ');
    expect(dialogText).toContain('Từ ngày');
    expect(dialogText).toContain('Đến ngày');

    const fromField = dialog.findAll(
      n => n.props.accessibilityLabel === 'Chọn từ ngày',
    )[0];
    const toField = dialog.findAll(
      n => n.props.accessibilityLabel === 'Chọn đến ngày',
    )[0];
    expect(textOf(fromField)).toContain('Tất cả ngày');
    expect(textOf(toField)).toContain('Tất cả ngày');

    // Preset "Hôm nay" uses serverNow() -> 12/11/2026 in Asia/Ho_Chi_Minh.
    const todayPreset = dialog.findAll(
      n =>
        typeof n.props.onPress === 'function' &&
        textOf(n).includes('Hôm nay'),
    )[0];
    await act(async () => {
      todayPreset.props.onPress();
    });
    expect(
      textOf(
        dialog.findAll(n => n.props.accessibilityLabel === 'Chọn từ ngày')[0],
      ),
    ).toContain('12/11/2026');
    expect(
      textOf(
        dialog.findAll(n => n.props.accessibilityLabel === 'Chọn đến ngày')[0],
      ),
    ).toContain('12/11/2026');

    // Interactive calendar picker on "Từ ngày" -> select 11/11/2026.
    await act(async () => {
      dialog
        .findAll(n => n.props.accessibilityLabel === 'Chọn từ ngày')[0]
        .props.onPress();
    });
    const day11 = dialog.findAll(
      n => n.props.accessibilityLabel === 'Ngày 11/11/2026',
    )[0];
    expect(day11).toBeDefined();
    await act(async () => {
      day11.props.onPress();
    });
    expect(
      textOf(
        dialog.findAll(n => n.props.accessibilityLabel === 'Chọn từ ngày')[0],
      ),
    ).toContain('11/11/2026');

    // Selecting "Nhập kho" keeps radio selected & applies real filter.
    const receiptRadio = dialog.findAll(
      n =>
        n.props.accessibilityRole === 'radio' &&
        textOf(n).includes('Nhập kho'),
    )[0];
    await act(async () => {
      receiptRadio.props.onPress();
    });
    const selectedReceipt = dialog.findAll(
      n =>
        n.props.accessibilityRole === 'radio' &&
        textOf(n).includes('Nhập kho'),
    )[0];
    expect(selectedReceipt.props.accessibilityState).toMatchObject({
      selected: true,
    });

    const applyBtn = dialog.findAll(
      n => n.props.accessibilityLabel === 'Áp dụng',
    )[0];
    await act(async () => {
      applyBtn.props.onPress();
    });
    await flush();

    const lastCall = h.calls[h.calls.length - 1];
    expect(lastCall.path).toContain('/timeline');
    expect(lastCall.options?.query?.source).toBe('LEDGER');

    const rows = tree!.root.findAllByType(P06EventRow);
    expect(rows).toHaveLength(2);
    expect(rows.map(r => r.props.event.event_id)).toEqual([
      e0.event_id,
      e3.event_id,
    ]);
    const screenJson = JSON.stringify(tree!.toJSON());
    expect(screenJson).toContain('11/11/2026 - 12/11/2026');

    // Reset restores unfiltered timeline.
    await act(async () => {
      tree!.root
        .findAll(
          n =>
            typeof n.props.onPress === 'function' &&
            textOf(n).includes('Bộ lọc lịch sử'),
        )[0]
        .props.onPress();
    });
    const reopened = tree!.root
      .findAllByType(Dialog)
      .find(d => d.props.visible)!;
    await act(async () => {
      reopened
        .findAll(n => n.props.accessibilityLabel === 'Đặt lại')[0]
        .props.onPress();
    });
    await act(async () => {
      reopened
        .findAll(n => n.props.accessibilityLabel === 'Áp dụng')[0]
        .props.onPress();
    });
    await flush();

    expect(tree!.root.findAllByType(P06EventRow)).toHaveLength(4);
    expect(JSON.stringify(tree!.toJSON())).toContain('Tất cả ngày');
  });

  it('pure helpers compute presets and filter timeline events deterministically in Vietnam time', () => {
    const now = Date.parse('2026-11-12T04:00:00Z');
    expect(p06PresetRange(1, now)).toEqual({
      fromDate: '2026-11-12',
      toDate: '2026-11-12',
    });
    expect(p06PresetRange(7, now)).toEqual({
      fromDate: '2026-11-06',
      toDate: '2026-11-12',
    });
    expect(p06PresetRange(30, now)).toEqual({
      fromDate: '2026-10-14',
      toDate: '2026-11-12',
    });
    expect(p06PresetRange(90, now)).toEqual({
      fromDate: '2026-08-15',
      toDate: '2026-11-12',
    });

    const events: P06Event[] = [
      {
        event_id: 'L1',
        source_event_id: '1',
        source: 'LEDGER',
        occurred_at: '2026-11-11T17:30:00Z',
        event_type: 'RECEIPT',
        signed_quantity: 5,
        quantity_applicability: 'STOCK_DELTA',
        item_id: null,
        document: null,
        from_status: null,
        to_status: null,
      },
      {
        event_id: 'L2',
        source_event_id: '2',
        source: 'LEDGER',
        occurred_at: '2026-11-11T16:30:00Z',
        event_type: 'COMPONENT_ISSUE',
        signed_quantity: -1,
        quantity_applicability: 'STOCK_DELTA',
        item_id: null,
        document: null,
        from_status: null,
        to_status: null,
      },
      {
        event_id: 'W1',
        source_event_id: '3',
        source: 'WARRANTY',
        occurred_at: null,
        event_type: 'RECEIVED',
        signed_quantity: null,
        quantity_applicability: 'NOT_APPLICABLE',
        item_id: null,
        document: null,
        from_status: null,
        to_status: null,
      },
    ];

    expect(
      filterP06TimelineEvents(events, {
        ...DEFAULT_P06_HISTORY_FILTER,
        type: 'ISSUE',
      }).map(e => e.event_id),
    ).toEqual(['L2']);

    expect(
      filterP06TimelineEvents(events, {
        type: 'ALL',
        fromDate: '2026-11-12',
        toDate: '2026-11-12',
        preset: 1,
      }).map(e => e.event_id),
    ).toEqual(['L1']);
  });
});
