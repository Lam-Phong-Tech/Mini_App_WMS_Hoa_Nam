import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppProviders } from '../src/app/App';
import { WarrantyIntakeScreen } from '../src/features/warranty/WarrantyIntakeScreen';
import { P09Dialog } from '../src/features/warranty/P09Presentation';
import { P09Error } from '../src/features/warranty/P09Support';
import { Input } from '../src/ui/Input';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { caseRow, deferred, envelope, harness, id, receipt, resolved } from './fixtures/p09Mock';

jest.mock('../src/services/geo/useGeo', () => ({
  useProvinces: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
  useWards: () => ({ items: [], phase: 'ready', reload: jest.fn() }),
}));

const rawCode = 'HN1|SKU=DCZC02-28|ITEM=SN-PN-COV-P00080-003|SER=SN-PN-COV-P00080-003';
const serial = 'SN-PN-COV-P00080-003';
const other = 'Đối soát WEB-APP 20261118 trên DEVTEST; kiểm tra quy trình, không xác nhận lỗi thiết bị thực tế.';
const note = 'Hồ sơ kiểm thử đối soát WEB-APP 20261118.';
const identity = { ...resolved, serial_number: serial };
const loadDefects = async () => ({ items: [{ id: id(70), name: 'Khác', status: 'ACTIVE' }] });
const loadPresentation = async () => ({
  item_id: identity.item_id,
  serial_number: serial,
  product_name: 'Khoan búa dùng pin không chổi than – DCZC02-28 (FK/H2K/Z)',
  customer_name: 'Hợp tác xã lúa gạo Thới Lai',
  customer_phone: '0901234512',
});
let tree: Renderer.ReactTestRenderer;

beforeEach(() => setAppStorageForTesting(createStorage(createMemoryBackend())));
afterEach(async () => { if (tree) await act(() => tree.unmount()); });

function button(label: string) {
  return tree.root.findAll(node =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  ).slice(-1)[0]!;
}
async function press(label: string) {
  expect(button(label)).toBeDefined();
  expect(button(label).props.disabled).not.toBe(true);
  await act(async () => { button(label).props.onPress(); });
}
async function field(label: string, value: string) {
  await act(async () => {
    tree.root.findAllByType(Input).find(node => node.props.label === label)!.props.onChangeText(value);
  });
}
async function fill(service: ReturnType<typeof harness>['service'], customerName = 'Hợp tác xã lúa gạo Thới Lai') {
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyIntakeScreen
          service={service}
          initialCode={rawCode}
          scanAvailable={false}
          loadDefects={loadDefects}
          loadResolvedPresentation={async result => ({
            ...await loadPresentation(),
            serial_number: result.serial_number ?? null,
            customer_name: customerName,
          })}
          onBack={() => {}}
          onScan={() => {}}
        />
      </AppProviders>,
    );
  });
  await press('Lỗi tiếp nhận');
  await act(async () => {
    const option = tree.root.findAll(node =>
      node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === 'Khác' &&
      typeof node.props.onPress === 'function',
    ).slice(-1)[0]!;
    option.props.onPress();
  });
  await press('Đóng');
  await field('Mô tả tình trạng khác*', other);
  await field('Ghi chú', note);
  await press('Tiếp nhận bảo hành');
}

it('confirmed identified intake sends once, shows busy, then shows verified success', async () => {
  const pending = deferred<unknown>();
  const h = harness(options => {
    if (options.path.endsWith('/resolve-code')) return envelope(identity);
    if (options.method === 'POST') return pending.promise;
    return envelope({ ...caseRow(), item_id: identity.item_id, serial_number: serial });
  });
  await fill(h.service);
  expect(h.calls.filter(call => call.method === 'POST' && call.path.endsWith('/warranty-cases'))).toHaveLength(0);
  const confirm = button('Tạo hồ sơ bảo hành');
  await act(async () => {
    confirm.props.onPress();
  });
  const writes = h.calls.filter(call => call.method === 'POST' && call.path.endsWith('/warranty-cases'));
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({
    item_id: identity.item_id,
    customer_name: 'Hợp tác xã lúa gạo Thới Lai',
    customer_phone: '0901234512',
    defect_ids: [id(70)],
    reported_defect: other,
    description: note,
  });
  expect(button('Đang tiếp nhận…').props.disabled).toBe(true);
  expect(JSON.stringify(tree.toJSON())).toContain('Đang gửi yêu cầu');
  await act(async () => { pending.resolve(envelope({ receipt: receipt() })); });
  expect(JSON.stringify(tree.toJSON())).toContain('Đã tiếp nhận bảo hành');
  expect(h.calls.filter(call => call.method === 'POST' && call.path.endsWith('/warranty-cases'))).toHaveLength(1);
});

it('confirmation displays the authoritative resolved serial instead of the raw QR', async () => {
  const h = harness(() => envelope(identity));
  await fill(h.service);
  const dialog = tree.root.findAllByType(P09Dialog).find(node =>
    node.props.title === 'Xác nhận tiếp nhận · Bước 2/2',
  )!;
  expect(dialog.props.message).toBe('Tiếp nhận sản phẩm SN-PN-COV-P00080-003.');
  expect(h.calls.filter(call => call.method === 'POST' && call.path.endsWith('/warranty-cases'))).toHaveLength(0);
});

it('a real preparation rejection renders an error without sending CREATE', async () => {
  const h = harness(() => envelope(identity));
  await fill(h.service, 'Khách hàng *');
  await press('Tạo hồ sơ bảo hành');
  const text = JSON.stringify(tree.toJSON());
  expect(text).toContain('Không thể tạo hồ sơ bảo hành');
  expect(tree.root.findByType(P09Error).props.error.code).toBe('P09_CUSTOMER_VALIDATION');
  expect(h.calls.filter(call => call.path.endsWith('/warranty-cases'))).toHaveLength(0);
  expect(button('Tiếp nhận bảo hành').props.disabled).toBe(false);
});

it('an uncertain transport result renders recovery and prevents another CREATE', async () => {
  const h = harness(options => {
    if (options.path.endsWith('/resolve-code')) return envelope(identity);
    throw new Error('Offline CREATE timeout');
  });
  await fill(h.service);
  await press('Tạo hồ sơ bảo hành');
  const text = JSON.stringify(tree.toJSON());
  expect(text).toContain('Chưa xác định kết quả');
  expect(text).toContain('Đối chiếu kết quả');
  expect(button('Tiếp nhận bảo hành').props.disabled).toBe(true);
  expect(h.calls.filter(call => call.path.endsWith('/warranty-cases'))).toHaveLength(1);
});

it.each([null, ''])('confirmation preserves the supplied code when resolved serial is %s', async serial_number => {
  const h = harness(() => envelope({ ...identity, serial_number }));
  await fill(h.service);
  const dialog = tree.root.findAllByType(P09Dialog).find(node =>
    node.props.title === 'Xác nhận tiếp nhận · Bước 2/2',
  )!;
  expect(dialog.props.message).toBe(`Tiếp nhận sản phẩm ${rawCode}.`);
  await press('Hủy');
  expect(h.calls.filter(call => call.path.endsWith('/warranty-cases'))).toHaveLength(0);
});
