import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text as NativeText } from 'react-native';
import { AppProviders } from '../src/app/App';
import { WarrantyCaseDetail } from '../src/features/warranty/WarrantyCaseDetail';
import { P09Value } from '../src/features/warranty/P09Presentation';
import type { P09Case } from '../src/services/wms/p09Warranty';
import {
  createMemoryBackend,
  createStorage,
  setAppStorageForTesting,
} from '../src/storage/storage';
import { caseRow, envelope, harness, id, pageMeta } from './fixtures/p09Mock';

let tree: Renderer.ReactTestRenderer | undefined;
beforeEach(() => setAppStorageForTesting(createStorage(createMemoryBackend())));
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
});

async function renderDetail(fields: Partial<P09Case>) {
  const detail = { ...caseRow(), ...fields };
  const h = harness(request =>
    request.path.endsWith('/' + id(4))
      ? envelope(detail)
      : envelope([], { ...pageMeta, total: 0 }),
  );
  await act(async () => {
    tree = Renderer.create(
      <AppProviders>
        <WarrantyCaseDetail
          service={h.service}
          warrantyCase={{
            ...caseRow(),
            description: 'STALE list note must not be displayed',
          }}
          onBack={() => {}}
        />
      </AppProviders>,
    );
  });
  return tree!.root
    .findAllByType(P09Value)
    .find(node => node.props.label === 'Ghi chú')!;
}

const noteText = (note: Renderer.ReactTestInstance) =>
  JSON.stringify(
    note.findAllByType(NativeText).map(node => node.props.children),
  );

test.each([
  [
    'equal to the reported defect',
    'QA DEVTEST same saved text',
    'QA DEVTEST same saved text',
  ],
  [
    'different from the reported defect',
    'QA DEVTEST saved intake note',
    'Reported symptom',
  ],
  [
    'on a legacy case without reported_defect',
    'Legacy saved intake description',
    null,
  ],
])(
  'shows the authoritative saved description as the intake note when %s',
  async (_, description, reported_defect) => {
    const note = await renderDetail({ description, reported_defect });
    expect(note.props.value).toBe(description);
    expect(noteText(note)).toContain(description);
    expect(JSON.stringify(tree!.toJSON())).not.toContain('STALE list note');
  },
);

test.each([undefined, null, ''])(
  'shows honest absence for description=%s without substituting the defect',
  async description => {
    const note = await renderDetail({
      description,
      reported_defect: 'Defect is not an intake note',
    });
    expect(noteText(note)).toContain('Chưa có dữ liệu');
    expect(noteText(note)).not.toContain('Defect is not an intake note');
    expect(JSON.stringify(tree!.toJSON())).not.toContain('STALE list note');
  },
);

test.each([
  ['secret saved description', 'secret saved description'],
  [null, null],
])(
  'respects free-text redaction for description=%s',
  async (description, reported_defect) => {
    const note = await renderDetail({
      description,
      reported_defect,
      free_text_redacted: true,
    });
    expect(noteText(note)).toContain('Nội dung được ẩn theo quyền');
    expect(JSON.stringify(tree!.toJSON())).not.toContain(
      'secret saved description',
    );
  },
);
