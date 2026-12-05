/* eslint-env jest */
/**
 * Thiết lập Jest.
 *
 * Chỉ thay các module **native** không nạp được trong Node. Không mock bất kỳ
 * logic nghiệp vụ hay tầng nền nào của ứng dụng.
 */

// Mock chính thức của thư viện đặt toàn bộ export dưới `default`,
// nên phải lấy `.default` thì các named export mới hiện ra.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

/**
 * `react-native-image-picker` la module native — nap trong Node se vo.
 *
 * Mock cho nem loi neu bi goi that: moi test chon anh deu **tiem** ban gia rieng
 * qua `PickerDeps`, nen hai ham nay khong bao gio duoc goi that. Nem loi ro rang
 * hon la im lang tra `undefined`.
 */
jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(() => {
    throw new Error('Test phai tiem PickerDeps.fromLibrary, khong goi that.');
  }),
  launchCamera: jest.fn(() => {
    throw new Error('Test phai tiem PickerDeps.fromCamera, khong goi that.');
  }),
}));

// Unit/component test phải truyền HTTP giả qua dependency injection. Chặn mạng
// thật ở đây để một effect vô tình mount không làm Jest giữ socket sau khi các
// assertion đã xong; test nào cần phản hồi mạng phải tự tiêm nó.
global.fetch = jest.fn(async () => {
  throw new Error('Test không được gọi HTTP thật. Hãy tiêm fetch/get giả.');
});

// Native bridge only. Real auth mapping, challenge guards and transport remain unmocked.
// This is process memory in Jest, not a fallback available in a shipped app.
const { NativeModules } = require('react-native');
let fixtureRefresh = null;
const fixtureTrust = new Map();
NativeModules.WmsSecureSession = {
  getRefreshToken: jest.fn(async () => fixtureRefresh),
  setRefreshToken: jest.fn(async value => {
    fixtureRefresh = value;
  }),
  clearRefreshToken: jest.fn(async () => {
    fixtureRefresh = null;
  }),
  getDeviceIdentity: jest.fn(
    async () => '11111111-1111-4111-8111-111111111111',
  ),
  getDeviceTrust: jest.fn(async key => fixtureTrust.get(key) ?? null),
  setDeviceTrust: jest.fn(async (key, value) => {
    fixtureTrust.set(key, value);
  }),
  clearDeviceTrust: jest.fn(async key => {
    fixtureTrust.delete(key);
  }),
};
