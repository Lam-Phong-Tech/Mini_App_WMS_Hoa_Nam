import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { AppProviders } from '../src/app/App';
import { resetHardwareBackForTest } from '../src/app/useHardwareBack';
import { clearSession, setSession } from '../src/auth/session';
import { P06LookupFlow } from '../src/features/lookup/p06LookupFlow';
import { P06LookupScreen } from '../src/features/lookup/P06LookupScreen';
import { P06PrintLabelDialog } from '../src/features/lookup/P06PrintLabelDialog';
import { P06StockRows } from '../src/features/lookup/P06Presentation';
import { p06ScopeKey } from '../src/services/wms/p06Catalog';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { Button } from '../src/ui/Button';
import { ScannerNativeText as Text } from '../src/ui/ScannerNativeText';
import { p06MockHarness, p06MockSession } from '../src/web/p06ReviewFixtures';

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

describe('P06 SN lookup fallback, print label dialog & S03 parity', () => {
  let tree: Renderer.ReactTestRenderer | undefined;

  beforeEach(() => {
    setAppStorageForTesting(createStorage(createMemoryBackend()));
    setSession(p06MockSession);
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree!.unmount();
      });
      tree = undefined;
    }
    resetHardwareBackForTest();
    clearSession();
  });

  it('keyword search by SN falls back to /items, displays SN card, and S02 loads SKU stock', async () => {
    const h = p06MockHarness();
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P06LookupScreen
            service={h.service}
            onHome={jest.fn()}
            initialViewState={{
              scopeKey: p06ScopeKey(p06MockSession),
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

    const searchInput = tree!.root.findByType(TextInput);
    await act(async () => {
      searchInput.props.onChangeText('MOCK-SN-9');
    });
    await act(async () => {
      searchInput.props.onSubmitEditing();
    });
    await flush();

    // Auto-opened single matching ITEM into S02 and fetched SKU stock
    expect(tree!.root.findAll(n => n.props.testID === 'p06-s02').length).toBeGreaterThan(0);
    const rendered = collectText(tree!.toJSON());
    expect(rendered).toContain('MOCK-SN-9');
    expect(rendered).toContain('CLEAN-01-9');
    const stockRows = tree!.root.findByType(P06StockRows);
    expect(stockRows.props.stock?.total_qty).toBe(12);
    expect(h.calls.some(c => c.path.endsWith('/items') && c.options?.query?.keyword === 'MOCK-SN-9')).toBe(true);
  });

  it('keyword search matching multiple SNs stays on S01 and renders ITEM cards with Khớp Serial chip', async () => {
    const h = p06MockHarness();
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P06LookupScreen
            service={h.service}
            onHome={jest.fn()}
            initialViewState={{
              scopeKey: p06ScopeKey(p06MockSession),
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

    const searchInput = tree!.root.findByType(TextInput);
    await act(async () => {
      searchInput.props.onChangeText('MOCK-SN-1');
    });
    await act(async () => {
      searchInput.props.onSubmitEditing();
    });
    await flush();

    expect(tree!.root.findAll(n => n.props.testID === 'p06-s01').length).toBeGreaterThan(0);
    const rendered = collectText(tree!.toJSON());
    expect(rendered).toContain('Khớp Serial');
    expect(rendered).toContain('MOCK-SN-1');
  });

  it('scanning a standalone SER= barcode or plain SN resolves matching product', async () => {
    const h = p06MockHarness();
    const flow = new P06LookupFlow(h.service);
    await flow.start(p06MockSession, undefined, 'HN1|SKU=XP-420B-BK|SER=MOCK-SN-1');
    expect(flow.snapshot().view.mode).toBe('serial');
    expect(flow.snapshot().view.query).toBe('MOCK-SN-1');
    expect(flow.snapshot().view.panel).toBe(2);

    const flowPlain = new P06LookupFlow(h.service);
    await flowPlain.start(p06MockSession, undefined, 'MOCK-SN-9');
    expect(flowPlain.snapshot().view.panel).toBe(2);
    expect(flowPlain.snapshot().detail.data?.data.card.serial_number).toBe('MOCK-SN-9');
  });

  it('unlocks In tem on S02 and lets operator configure label print before printer connection', async () => {
    const h = p06MockHarness();
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P06LookupScreen
            service={h.service}
            onHome={jest.fn()}
            initialViewState={{
              scopeKey: p06ScopeKey(p06MockSession),
              query: 'MOCK-SN-1',
              mode: 'keyword',
              category: 'ALL',
              status: 'ACTIVE',
              panel: 2,
              identity: { type: 'ITEM', id: h.items[1].item_id! },
              source: 'ALL',
              scroll: { 1: 0, 2: 0, 3: 0, 4: 0 },
            }}
          />
        </AppProviders>,
      );
    });
    await flush();

    const printBtn = tree!.root.findAll(
      n =>
        n.props.accessibilityRole === 'button' &&
        typeof n.props.onPress === 'function' &&
        n.findAllByType(Text).some(t => t.props.children === 'In tem'),
    )[0];
    expect(printBtn).toBeDefined();
    expect(printBtn.props.disabled).toBeFalsy();

    await act(async () => {
      printBtn.props.onPress();
    });

    const dialog = tree!.root.findByType(P06PrintLabelDialog);
    expect(dialog.props.visible).toBe(true);
    expect(collectText(tree!.toJSON())).toContain('Máy in chưa kết nối');
    expect(collectText(tree!.toJSON())).toContain('SN: MOCK-SN-1');

    const incBtn = tree!.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Tăng số lượng tem' &&
        typeof n.props.onPress === 'function',
    )[0];
    await act(async () => {
      incBtn.props.onPress();
    });
    expect(
      tree!.root.find(
        n => n.props.testID === 'p06-print-copies' && n.type === Text,
      ).props.children,
    ).toBe(2);

    const prepareBtn = dialog
      .findAllByType(Button)
      .find(b => b.props.label === 'Chuẩn bị in')!;
    await act(async () => {
      prepareBtn.props.onPress();
    });
    const note = collectText(
      tree!.root.find(n => n.props.testID === 'p06-print-ready-note'),
    );
    expect(note).toContain('Đã chuẩn bị mẫu 2 tem');
  });

  it('S03 displays clean Phạm vi tồn kho heading without stray quotes', async () => {
    const h = p06MockHarness();
    await act(async () => {
      tree = Renderer.create(
        <AppProviders>
          <P06LookupScreen
            service={h.service}
            onHome={jest.fn()}
            initialViewState={{
              scopeKey: p06ScopeKey(p06MockSession),
              query: '',
              mode: 'keyword',
              category: 'PRODUCT',
              status: 'ACTIVE',
              panel: 3,
              identity: { type: 'SKU', id: h.cards[0].sku_id },
              source: 'ALL',
              scroll: { 1: 0, 2: 0, 3: 0, 4: 0 },
            }}
          />
        </AppProviders>,
      );
    });
    await flush();

    const output = collectText(tree!.toJSON());
    expect(output).toContain('Phạm vi tồn kho');
    expect(output).not.toContain("'Tồn kho theo vị trí'");
  });
});
