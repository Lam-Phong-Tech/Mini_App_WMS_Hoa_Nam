import { NativeModules, Platform } from 'react-native';
import { pickP12Attachment } from '../src/native/p12AttachmentPicker';
import { pickP12Attachment as pickWeb } from '../src/native/p12AttachmentPicker.web';

beforeEach(() => {
  Object.defineProperty(Platform, 'OS', {
    value: 'android',
    configurable: true,
  });
});
test('native picker rejects arbitrary paths and preserves only validated content URI metadata', async () => {
  NativeModules.P12Documents = {
    pickAttachment: async () => ({
      uri: 'https://untrusted.test/x',
      name: 'x.pdf',
      mime: 'application/pdf',
      bytes: 10,
    }),
    cancelAttachmentPick: jest.fn(),
  };
  await expect(pickP12Attachment(['application/pdf'])).rejects.toThrow();
  NativeModules.P12Documents.pickAttachment = async () => ({
    uri: 'content://provider/x',
    name: 'x.pdf',
    mime: 'application/pdf',
    bytes: 10,
  });
  await expect(pickP12Attachment(['application/pdf'])).resolves.toMatchObject({
    file: {
      uri: 'content://provider/x',
      name: 'x.pdf',
      type: 'application/pdf',
    },
    bytes: 10,
  });
});
test('native picker abort settles without returning a file or blocking the next selection', async () => {
  const cancel = jest.fn();
  NativeModules.P12Documents = {
    pickAttachment: () => new Promise(() => undefined),
    cancelAttachmentPick: cancel,
  };
  const controller = new AbortController();
  const pending = pickP12Attachment(['application/pdf'], controller.signal);
  controller.abort();
  await expect(pending).resolves.toBeUndefined();
  expect(cancel).toHaveBeenCalledTimes(1);
});
test('web chooser accepts the original File bytes and cleans up input on selection or abort', async () => {
  const inputs: any[] = [];
  const fakeDocument = {
    body: { appendChild: jest.fn() },
    createElement: () => {
      const input = {
        type: '',
        accept: '',
        files: [] as any[],
        style: {},
        onchange: null as any,
        oncancel: null as any,
        click: jest.fn(),
        remove: jest.fn(),
      };
      inputs.push(input);
      return input;
    },
  };
  const previous = (globalThis as any).document;
  (globalThis as any).document = fakeDocument;
  try {
    const pending = pickWeb(['application/pdf']);
    const file = { name: 'invoice.pdf', type: 'application/pdf', size: 12 };
    inputs[0].files = [file];
    inputs[0].onchange();
    const result = await pending;
    expect(result?.file.blob).toBe(file);
    expect(inputs[0].accept).toBe('application/pdf');
    expect(inputs[0].remove).toHaveBeenCalledTimes(1);
    const controller = new AbortController();
    const aborted = pickWeb(['image/png'], controller.signal);
    controller.abort();
    await expect(aborted).resolves.toBeUndefined();
    expect(inputs[1].remove).toHaveBeenCalledTimes(1);
  } finally {
    (globalThis as any).document = previous;
  }
});
