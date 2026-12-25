/** Native boundaries are unavailable in Jest; scanner validation remains real. */
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: { HNImageQrScanner: { decode: jest.fn() } },
}));

import { NativeModules, Platform } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import {
  decodeQrImage,
  pickQrImage,
  supportsImageQrScan,
} from '../src/features/scan/imageQrScanner';

const picker = launchImageLibrary as jest.Mock;
const decoder = NativeModules.HNImageQrScanner.decode as jest.Mock;
const photo = { uri: 'file:///data/user/0/app/cache/photo.jpg', type: 'image/jpeg' };
const noCode = 'Không tìm thấy QR/Barcode trong ảnh. Hãy chọn ảnh rõ nét hơn.';
const invalidImage = 'Chỉ chọn tệp hình ảnh để quét QR/Barcode.';

beforeEach(() => {
  jest.clearAllMocks();
  picker.mockReset();
  decoder.mockReset();
  (Platform as { OS: string }).OS = 'android';
});

test('enables image scanning only when the Android decoder is installed', () => {
  expect(supportsImageQrScan).toBe(true);
  const module = NativeModules.HNImageQrScanner;
  try {
    delete NativeModules.HNImageQrScanner;
    jest.isolateModules(() => {
      expect(require('../src/features/scan/imageQrScanner').supportsImageQrScan).toBe(false);
    });
  } finally {
    NativeModules.HNImageQrScanner = module;
  }
});

test('opens one-photo picker without base64/extra metadata and exposes only URI/type', async () => {
  picker.mockResolvedValue({ assets: [{ ...photo, fileName: 'private.jpg', originalPath: '/private', id: 'private-id', base64: 'not-requested' }] });
  await expect(pickQrImage()).resolves.toEqual(photo);
  expect(picker).toHaveBeenCalledWith({
    mediaType: 'photo', selectionLimit: 1, includeBase64: false, includeExtra: false,
  });
  expect(decoder).not.toHaveBeenCalled();
});

test.each([{ didCancel: true }, { assets: [] }, {}])('returns silently on cancellation or no selection: %j', async response => {
  picker.mockResolvedValue(response);
  await expect(pickQrImage()).resolves.toBeUndefined();
  expect(decoder).not.toHaveBeenCalled();
});

test('selecting the same photo twice starts a fresh picker each time', async () => {
  picker.mockResolvedValue({ assets: [photo] });
  await expect(pickQrImage()).resolves.toEqual(photo);
  await expect(pickQrImage()).resolves.toEqual(photo);
  expect(picker).toHaveBeenCalledTimes(2);
});

test.each([
  { errorCode: 'permission', errorMessage: 'file:///private/photo.jpg' },
  { errorCode: 'others', errorMessage: 'private image data' },
])('reports a sanitized picker error: %j', async response => {
  picker.mockResolvedValue(response);
  await expect(pickQrImage()).rejects.toThrow('Không mở được bộ chọn ảnh.');
});

test('does not expose native exception text from the picker', async () => {
  picker.mockRejectedValue(new Error('file:///private/photo.jpg'));
  await expect(pickQrImage()).rejects.toThrow('Không mở được bộ chọn ảnh.');
});

test('decodes the selected local URI and preserves actual payload characters', async () => {
  decoder.mockResolvedValue([{ rawValue: '  HN1|SKU=TC26|ITEM=001|SER=001  ', format: 'qr_code' }]);
  await expect(decodeQrImage(photo)).resolves.toEqual({ code: 'HN1|SKU=TC26|ITEM=001|SER=001', format: 'qr_code' });
  expect(decoder).toHaveBeenCalledWith(photo.uri);
});

test('accepts a content URI without translating it into an upload or guessed code', async () => {
  decoder.mockResolvedValue([{ rawValue: 'BOX-SEED-0001', format: 'code_128' }]);
  await expect(decodeQrImage({ uri: 'content://media/picker/42', type: 'image/png' })).resolves.toEqual({ code: 'BOX-SEED-0001', format: 'code_128' });
  expect(decoder).toHaveBeenCalledWith('content://media/picker/42');
});

test('multiple codes return only the first nonblank native result, like web', async () => {
  decoder.mockResolvedValue([
    { format: 'unknown' },
    { rawValue: '   ', format: 'qr_code' },
    { rawValue: ' FIRST ', format: 'code_128' },
    { rawValue: 'SECOND', format: 'qr_code' },
  ]);
  await expect(decodeQrImage(photo)).resolves.toEqual({ code: 'FIRST', format: 'code_128' });
});

test('a decoded URL is returned as text without being opened', async () => {
  decoder.mockResolvedValue([{ rawValue: 'https://example.invalid/qr', format: 'qr_code' }]);
  await expect(decodeQrImage(photo)).resolves.toEqual({ code: 'https://example.invalid/qr', format: 'qr_code' });
});

test.each([[], [{ rawValue: '' }], [{ rawValue: '  ' }], null, {}, [{ rawValue: 17 }]])('empty/malformed decoder output never fabricates success: %j', async response => {
  decoder.mockResolvedValue(response);
  await expect(decodeQrImage(photo)).rejects.toThrow(noCode);
});

test('decoder failures use the web no-code message without private URI/error text', async () => {
  decoder.mockRejectedValue(new Error('permission denied file:///private/photo.jpg'));
  await expect(decodeQrImage(photo)).rejects.toThrow(noCode);
});

test.each([
  undefined, 'file:///photo.jpg', {}, { ...photo, type: 'video/mp4' },
  { ...photo, uri: 'https://example.invalid/photo.jpg' },
  { ...photo, uri: 'data:image/png;ignored' },
  { ...photo, uri: 'file://remote-host/photo.jpg' },
  { ...photo, uri: 'content://' },
  { ...photo, uri: '' },
])('rejects non-image or non-local input before native decoding: %j', async input => {
  await expect(decodeQrImage(input)).rejects.toThrow(invalidImage);
  expect(decoder).not.toHaveBeenCalled();
});

test('rejects a picker asset with remote URI before it reaches a scan caller', async () => {
  picker.mockResolvedValue({ assets: [{ ...photo, uri: 'https://example.invalid/photo.jpg' }] });
  await expect(pickQrImage()).rejects.toThrow(invalidImage);
});

test('unsupported native platforms keep the feature hidden and never launch the picker', async () => {
  (Platform as { OS: string }).OS = 'ios';
  jest.isolateModules(() => {
    expect(require('../src/features/scan/imageQrScanner').supportsImageQrScan).toBe(false);
  });
  await expect(pickQrImage()).resolves.toBeUndefined();
  expect(picker).not.toHaveBeenCalled();
});
