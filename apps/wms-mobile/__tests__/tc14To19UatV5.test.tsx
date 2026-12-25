jest.mock('../src/config/p09Release', () => ({
  ...jest.requireActual('../src/config/p09Release'),
  p09DevReadEnabled: () => false,
}));
jest.mock('../src/services/geo/useGeo', () => ({
  useProvinces: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
  useWards: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
}));

import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { AppProviders } from '../src/app/App';
import { P08FilterDialog } from '../src/features/history/P08FilterDialog';
import { P08HistoryScreen } from '../src/features/history/P08HistoryScreen';
import { P08Text } from '../src/features/history/P08Presentation';
import * as serverClock from '../src/auth/serverClock';
import { P09ScanEntry } from '../src/features/warranty/P09ScanEntry';
import { WarrantyIntakeScreen } from '../src/features/warranty/WarrantyIntakeScreen';
import { Button } from '../src/ui/Button';
import { Dialog } from '../src/ui/Dialog';
import { Input } from '../src/ui/Input';
import {
  harness as p08Harness,
  id as p08Id,
} from './fixtures/p08Mock';
import {
  envelope,
  harness as p09Harness,
  resolved,
} from './fixtures/p09Mock';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';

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
  jest.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    tree = Renderer.create(<AppProviders>{element}</AppProviders>);
  });
}

describe('UAT_Test_v5 TC_UAT_14..19 fixes', () => {
  it('TC_UAT_14: P08FilterDialog shows close button and 2x2 non-wrapping date shortcut grid', async () => {
    jest.spyOn(serverClock,'serverNow').mockReturnValue(Date.parse('2026-11-18T05:00:00Z'));
    const cancel=jest.fn(),apply=jest.fn();
    await mount(
      <P08FilterDialog
        visible
        section="dates"
        timezone="Asia/Ho_Chi_Minh"
        filters={{ date_mode: 'ALL', source: 'ALL', business: 'ALL' }}
        onCancel={cancel}
        onApply={apply}
      />,
    );

    const dialog = tree!.root.findByType(Dialog);
    expect(dialog.props.showCloseButton).toBe(true);

    const control=(label:string)=>dialog.findAll(n=>
      n.props.accessibilityRole==='button'&&n.props.accessibilityLabel===label&&
      typeof n.props.onPress==='function')[0];
    const closeBtn=control('Đóng');
    expect(closeBtn).toBeDefined();

    const labels=['Hôm nay','7 ngày','30 ngày','90 ngày'];
    const shortcuts=labels.map(control);
    const grid=shortcuts[0]?.parent;
    expect(grid).toBeDefined();
    expect(StyleSheet.flatten(grid!.props.style)).toMatchObject({flexDirection:'row',flexWrap:'wrap'});
    expect(shortcuts).toHaveLength(4);
    for (const [index,btn] of shortcuts.entries()) {
      expect(btn).toBeDefined();
      expect(btn.parent).toBe(grid);
      const flatStyle = StyleSheet.flatten(btn.props.style);
      expect(flatStyle.width).toBe('48%');
      expect(flatStyle.flexShrink??0).toBe(0);
      expect(btn.findAllByType(P08Text).map(node=>node.props.children)).toEqual([labels[index]]);
    }
    for(const [label,dates] of [
      ['Hôm nay',{date_mode:'DATE',date:'2026-11-18'}],
      ['7 ngày',{date_mode:'RANGE',from:'2026-11-12',to:'2026-11-18'}],
      ['30 ngày',{date_mode:'RANGE',from:'2026-10-20',to:'2026-11-18'}],
      ['90 ngày',{date_mode:'RANGE',from:'2026-08-21',to:'2026-11-18'}],
    ] as const){
      const before=apply.mock.calls.length;
      await act(async()=>control(label).props.onPress());
      expect(apply).toHaveBeenCalledTimes(before);
      await act(async()=>dialog.findAllByType(Button).find(node=>node.props.label==='Áp dụng')!.props.onPress());
      expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({source:'ALL',business:'ALL',...dates}));
    }
    expect(apply).toHaveBeenCalledTimes(4);
    await act(async()=>closeBtn.props.onPress());
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledTimes(4);
  });

  it('TC_UAT_15 & TC_UAT_17: S02 shows visible hero card without fake gaps, fake Đính kèm (2), fake actor, or broken scan link on DOCUMENT', async () => {
    const h = p08Harness();
    await mount(
      <P08HistoryScreen
        context={h.readContext()}
        service={h.api}
        onBack={jest.fn()}
        onOpenDocument={jest.fn()}
        initialRecordId={`DOCUMENT:${p08Id(9)}`}
      />,
    );

    const hero = tree!.root.findAll(n => n.props.testID === 'P08.detail.hero')[0];
    expect(hero).toBeDefined();
    const heroStyle = StyleSheet.flatten(hero.props.style) || {};
    expect(heroStyle.height).not.toBe(0);
    expect(heroStyle.opacity).not.toBe(0);

    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('Chứng từ liên quan');
    expect(json).toContain('Đính kèm');
    expect(json).not.toContain('Đính kèm (2)');
    expect(json).not.toContain('Minh Anh');
    expect(json).not.toContain('ĐH-2026-1023');
    expect(json).not.toContain('09/09/2026 08:32:00');
    expect(
      tree!.root.findAllByType(Button).find(b => b.props.label === 'Xem phiên quét'),
    ).toBeUndefined();
    expect(
      tree!.root.findAll(n => n.props.accessibilityLabel === 'Xem phiên quét'),
    ).toHaveLength(0);
  });

  it('TC_UAT_16: S02 Xem phiên quét on SCAN record opens S03 Phiên quét via controller.session()', async () => {
    const h = p08Harness();
    await mount(
      <P08HistoryScreen
        context={h.readContext()}
        service={h.api}
        onBack={jest.fn()}
        onOpenDocument={jest.fn()}
        initialRecordId={`SCAN:${p08Id(9)}`}
      />,
    );

    const sessionBtn = tree!.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Xem phiên quét');
    expect(sessionBtn).toBeDefined();

    await act(async () => {
      sessionBtn!.props.onPress();
    });

    expect(
      h.calls.some(c => c.path.includes(`/scan-sessions/${p08Id(9)}`)),
    ).toBe(true);
    expect(JSON.stringify(tree!.toJSON())).toContain('Phiên quét');
  });

  it('TC_UAT_18: P09ScanEntry renders manual entry row with Kiểm tra mã, borderless Thu gọn, and updated helper', async () => {
    await mount(
      <P09ScanEntry
        value=""
        onChange={jest.fn()}
        onCheck={jest.fn()}
        onRead={jest.fn()}
        locked={false}
        resolving={false}
        cameraAvailable={false}
      />,
    );

    const findManualBtn = () =>
      tree!.root.find(
        n =>
          n.props.accessibilityRole === 'button' &&
          n.props.accessibilityLabel === 'Nhập tay' &&
          typeof n.type !== 'string',
      );

    expect(findManualBtn().props.accessibilityState?.expanded).toBe(false);
    await act(async () => {
      findManualBtn().props.onPress();
    });
    expect(findManualBtn().props.accessibilityState?.expanded).toBe(true);

    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('Nhập mã sản phẩm');
    expect(json).toContain('Serial sản phẩm *');
    expect(json).toContain('Nhập serial, rồi nhấn Enter hoặc Kiểm tra mã.');

    const input = tree!.root
      .findAllByType(Input)
      .find(i => i.props.accessibilityLabel === 'Mã sản phẩm / serial*');
    expect(input).toBeDefined();
    expect(input!.props.placeholder).toBe('Ví dụ: HN12345');

    const checkBtn = tree!.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Kiểm tra mã');
    expect(checkBtn).toBeDefined();
    expect(checkBtn!.props.variant).toBe('primary');

    const collapseBtn = tree!.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Thu gọn');
    expect(collapseBtn).toBeDefined();
    expect(StyleSheet.flatten(collapseBtn!.props.style).borderWidth).toBe(0);
  });

  it('TC_UAT_19: WarrantyIntakeScreen enforces single-select radio for symptom picker with Đang chọn footer', async () => {
    const h = p09Harness(() => envelope(resolved));
    await mount(
      <WarrantyIntakeScreen
        service={h.service}
        initialCode={resolved.serial_number}
        onBack={jest.fn()}
        onScan={jest.fn()}
        onCreated={jest.fn()}
        onOpenExisting={jest.fn()}
        loadDefects={async () => ({ items: [], meta: { total: 0 } })}
      />,
    );

    const openPickerBtn = tree!.root
      .findAllByType(Button)
      .find(b => b.props.label === 'Chọn tình trạng của thiết bị');
    expect(openPickerBtn).toBeDefined();

    await act(async () => {
      openPickerBtn!.props.onPress();
    });

    const dialog = tree!.root.findByType(Dialog);
    expect(dialog.props.showCloseButton).toBe(true);

    const searchInput = dialog
      .findAllByType(Input)
      .find(i => i.props.accessibilityLabel === 'Tìm lỗi tiếp nhận');
    expect(searchInput).toBeDefined();
    expect(searchInput!.props.label).toBe('Tìm kiếm');
    expect(searchInput!.props.placeholder).toBe(
      'Tìm lỗi: nguồn, giấy, kết nối...',
    );

    const radioGroup = dialog.find(
      n => n.props.accessibilityRole === 'radiogroup',
    );
    const radios = () =>
      radioGroup.findAll(
        n =>
          n.props.accessibilityRole === 'radio' && typeof n.type !== 'string',
      );
    expect(radios().length).toBeGreaterThan(2);

    const powerOff = radios().find(
      r => r.props.accessibilityLabel === 'Máy không lên nguồn',
    )!;
    await act(async () => {
      powerOff.props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain(
      'Đang chọn: Máy không lên nguồn',
    );

    const usb = radios().find(
      r => r.props.accessibilityLabel === 'Không kết nối USB',
    )!;
    await act(async () => {
      usb.props.onPress();
    });

    const checkedLabels = [
      ...new Set(
        radios()
          .filter(r => r.props.accessibilityState?.checked)
          .map(r => r.props.accessibilityLabel),
      ),
    ];
    expect(checkedLabels).toEqual(['Không kết nối USB']);
    expect(JSON.stringify(tree!.toJSON())).toContain(
      'Đang chọn: Không kết nối USB',
    );
  });
});
