import {NativeModules, Platform} from 'react-native';
import {saveP12Binary} from '../src/native/p12Files';
import {createHash} from 'node:crypto';
import {nativeSave1130, nativeSave1107} from './fixtures/nativeSavePng20261118';

const originalReader = global.FileReader;
const originalBridge = NativeModules.P12Documents;
const bytes = Buffer.from(nativeSave1130.base64, 'base64');
const read = jest.fn();
const bridge = {save: jest.fn(), open: jest.fn(), cancel: jest.fn()};
// RN Blob's bytes live behind a native descriptor, not JS arrayBuffer()/fetch.
const blob = (size = bytes.length, type = 'image/png') => ({
  size, type, data: {blobId: 'owned-response', offset: 0, size, type},
} as unknown as Blob);
let dataUrl: string;
beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.clearAllMocks();
  NativeModules.P12Documents = bridge;
  dataUrl = 'data:image/png;base64,' + bytes.toString('base64');
  global.FileReader = class {
    result: string | null = null;
    onload?: () => void;
    readAsDataURL(value: Blob) {
      read(value);
      this.result = dataUrl;
      this.onload?.();
    }
  } as unknown as typeof FileReader;
  bridge.save.mockResolvedValue({uri: 'content://downloads/document/owned', bytes: bytes.length});
});
afterEach(() => {
  global.FileReader = originalReader;
  NativeModules.P12Documents = originalBridge;
  jest.restoreAllMocks();
});

test('real native adapter transfers all 1130 bytes from an RN-shaped owner Blob unchanged', async () => {
  const source = blob();
  const result = await saveP12Binary(source, 'owned.png', 'image/png');
  expect(read).toHaveBeenCalledWith(source);
  expect(bridge.save).toHaveBeenCalledWith(bytes.toString('base64'), 'owned.png', 'image/png');
  expect(Buffer.from(bridge.save.mock.calls[0][0], 'base64')).toEqual(bytes);
  expect(createHash('sha256').update(Buffer.from(bridge.save.mock.calls[0][0], 'base64')).digest('hex')).toBe(nativeSave1130.sha256);
  expect(result).toEqual({uri: 'content://downloads/document/owned', bytes: 1130});
});

test('a zero-byte source cannot open native Save or report zero-byte success', async () => {
  dataUrl = 'data:image/png;base64,';
  bridge.save.mockResolvedValue({uri: 'content://downloads/document/empty', bytes: 0});
  await expect(saveP12Binary(blob(0), 'empty.png', 'image/png')).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
  expect(bridge.save).not.toHaveBeenCalled();
});

test.each(['data:image/png;base64,', 'data:image/png;base64,YQ==', 'data:image/png;base64,invalid?']) (
  'empty, truncated or malformed native-reader data cannot open the save picker (%s)', async value => {
    dataUrl = value;
    await expect(saveP12Binary(blob(), 'owned.png', 'image/png')).rejects.toThrow();
    expect(bridge.save).not.toHaveBeenCalled();
  },
);

test.each(['https://foreign.invalid/file.png', 'file:///unowned/file.png', '', 'content://']) (
  'a foreign or invalid save URI cannot be reported as native success (%s)', async uri => {
    bridge.save.mockResolvedValue({uri, bytes: bytes.length});
    await expect(saveP12Binary(blob(), 'owned.png', 'image/png')).rejects.toThrow();
  },
);

test.each([0, 1129, 1131, Number.NaN])('native saved byte count %s cannot pass as 1130 original bytes', async count => {
  bridge.save.mockResolvedValue({uri: 'content://downloads/document/owned', bytes: count});
  await expect(saveP12Binary(blob(), 'owned.png', 'image/png')).rejects.toThrow();
});

test('a legitimate 1107-byte image still saves and a declined native save stays a cancellation', async () => {
  const image = Buffer.from(nativeSave1107.base64, 'base64');
  dataUrl = 'data:image/png;base64,' + image.toString('base64');
  bridge.save.mockResolvedValueOnce({uri: 'content://downloads/document/first-file', bytes: image.length});
  expect((await saveP12Binary(blob(1107), 'first-file.png', 'image/png')).bytes).toBe(1107);
  expect(createHash('sha256').update(Buffer.from(bridge.save.mock.calls[0][0], 'base64')).digest('hex')).toBe(nativeSave1107.sha256);
  const cancelled = Object.assign(new Error('Declined'), {code: 'P12_SAVE_CANCELLED'});
  bridge.save.mockRejectedValueOnce(cancelled);
  await expect(saveP12Binary(blob(1107), 'first-file.png', 'image/png')).rejects.toBe(cancelled);
});

test('an actor/owner abort during native Blob conversion cannot open Save from a late reader callback', async () => {
  let complete!: () => void;
  const abortReader = jest.fn();
  global.FileReader = class {
    result = dataUrl;
    onload?: () => void;
    readAsDataURL() { complete = () => this.onload?.(); }
    abort() { abortReader(); }
  } as unknown as typeof FileReader;
  const c = new AbortController();
  const saving = saveP12Binary(blob(), 'owned.png', 'image/png', c.signal);
  c.abort();
  complete();
  await expect(saving).rejects.toMatchObject({code: 'P12_SAVE_CANCELLED'});
  expect(abortReader).toHaveBeenCalled();
  expect(bridge.save).not.toHaveBeenCalled();
});
