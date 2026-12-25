import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useHardwareBack } from '../../app/useHardwareBack';
import {
  formatDocumentTimestamp,
  parseDocumentTimestamp,
} from '../../services/wms/documentTimestamps';
import type {
  PlannedReceipt,
  PlannedReceiptLine,
  PlannedScanEntry,
  PlannedScanSource,
} from '../../services/wms/plannedReceipt';
import { OPERATION_PALETTE } from '../../theme/operationPalette';
import { HN_UI } from '../../theme/uiKitV3';
import { Dialog } from '../../ui/Dialog';
import { PostStockDialog } from '../../ui/PostStockDialog';
import { Input } from '../../ui/Input';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import { Sheet } from '../../ui/Sheet';
import {
  BusinessScanScreen,
  type ScanFeedback,
} from '../scan/BusinessScanScreen';
import { parseComponentBoxQuantity } from './inboundDraft';
import { p04DocumentNoLabel } from './p04DocumentNumber';
import { P04Action, P04Frame, P04Info } from './P04Frame';
import { P04Icon } from './P04Icon';
import type { P04ViewState } from './p04View';
import {
  createPlannedReceiptFlow,
  plannedTotals,
  type PlannedReceiptFlow as Flow,
  type PlannedReceiptState,
} from './plannedReceiptFlow';

const ink = OPERATION_PALETTE.inbound;
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  card: {
    padding: 14,
    borderWidth: 1,
    borderColor: HN_UI.border,
    borderRadius: 12,
    backgroundColor: HN_UI.surface,
    gap: 6,
    marginBottom: 10,
  },
  title: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
    color: HN_UI.textPrimary,
  },
  text: { fontSize: 13, lineHeight: 20, color: HN_UI.textPrimary },
  muted: { fontSize: 12, lineHeight: 18, color: HN_UI.textMuted },
  short: { color: HN_UI.warning, fontWeight: '700' },
  done: { color: HN_UI.success, fontWeight: '700' },
  icon: { padding: 10, borderRadius: 10, backgroundColor: ink.soft },
  tabs: { flexDirection: 'row', gap: 8, marginVertical: 10 },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: HN_UI.border,
  },
  selected: { borderBottomColor: HN_UI.primary },
  search: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { gap: 8 },
});
const time = (value: string | null) =>
  formatDocumentTimestamp(parseDocumentTimestamp(value ?? undefined), {
    seconds: true,
  });

function LineCard({ line }: { line: PlannedReceiptLine }) {
  const missing = line.documentQty - line.scannedQty,
    unit = line.unit ? ` ${line.unit}` : '';
  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {line.skuName ?? line.skuCode ?? 'Chưa có tên hàng'}
      </Text>
      <Text selectable style={styles.text}>
        SKU: {line.skuCode ?? 'Chưa có mã'}
      </Text>
      <Text style={styles.muted}>
        {`SL chứng từ: ${line.documentQty}${unit} · Đã quét: ${line.scannedQty}${unit}`}
      </Text>
      <Text style={[styles.text, missing === 0 ? styles.done : styles.short]}>
        {missing === 0
          ? 'Đã đủ'
          : missing > 0
          ? `Còn thiếu ${missing}${unit}`
          : `Vượt ${-missing}${unit}`}
      </Text>
    </View>
  );
}
function Summary({ document }: { document: PlannedReceipt }) {
  const totals = plannedTotals(document);
  return (
    <View style={styles.card}>
      <Text selectable style={styles.title}>
        {p04DocumentNoLabel(document.documentNo)}
      </Text>
      {!!document.sourceReference && (
        <Text selectable style={styles.text}>
          Số chứng từ: {document.sourceReference}
        </Text>
      )}
      <Text style={styles.text}>
        Kho nhận: {document.warehouseName ?? 'Chưa có tên kho trên phiếu'}
      </Text>
      {!!document.note && (
        <Text style={styles.text}>Ghi chú: {document.note}</Text>
      )}
      <Text style={styles.muted}>Lập lúc {time(document.createdAt)}</Text>
      <Text style={[styles.text, totals.complete ? styles.done : styles.short]}>
        {`Đã quét ${totals.scanned}/${totals.required}${
          totals.complete ? ' · Đã đủ' : ` · Còn thiếu ${totals.remaining}`
        }`}
      </Text>
    </View>
  );
}

export interface PlannedReceiptNativeFlowProps {
  onExit: () => void;
  /** Chỉ test truyền vào; app dùng dịch vụ, bộ nhớ và ca thật. */
  createFlow?: (onChange: (state: PlannedReceiptState) => void) => Flow;
}

export function PlannedReceiptNativeFlow({
  onExit,
  createFlow,
}: PlannedReceiptNativeFlowProps): React.ReactElement {
  const [, render] = useState(0);
  const owner = useRef<Flow | null>(null);
  if (!owner.current) {
    const onChange = () => render(value => value + 1);
    owner.current = createFlow
      ? createFlow(onChange)
      : createPlannedReceiptFlow({ onChange });
  }
  const flow = owner.current,
    state = flow.snapshot();
  const [query, setQuery] = useState('');
  const [box, setBox] = useState<{ raw: string; source: PlannedScanSource }>();
  const [quantity, setQuantity] = useState('');
  const [quantityError, setQuantityError] = useState<string>();
  const [removing, setRemoving] = useState<PlannedScanEntry>();
  const [posting, setPosting] = useState(false);
  const [view, setView] = useState<P04ViewState>({});
  useEffect(() => {
    flow.openList().catch(() => undefined);
    return () => flow.dispose();
  }, [flow]);

  const { document, journal } = state;
  const run = (work: Promise<unknown>) => {
    work.catch(() => undefined);
  };
  const back = () => {
    if (state.writing) return;
    if (box) return setBox(undefined);
    if (removing) return setRemoving(undefined);
    if (posting) return setPosting(false);
    if (state.notice) return flow.dismissNotice();
    if (state.step === 'list') return onExit();
    if (state.step === 'detail' || state.step === 'done')
      return run(flow.openList());
    if (state.step === 'check' && !journal && document?.canContinue)
      return flow.startScan();
    flow.backToDetail();
  };
  useHardwareBack(() => {
    back();
    return true;
  });

  async function scan(
    raw: string,
    source: PlannedScanSource,
  ): Promise<ScanFeedback> {
    const outcome = await flow.scan(raw, source);
    const next = flow.snapshot();
    if (outcome.requiresInput && !next.journal && !next.notice) {
      setQuantity('');
      setQuantityError(undefined);
      setBox({ raw, source });
    }
    return outcome;
  }
  async function confirmBox() {
    if (!box) return;
    const count = parseComponentBoxQuantity(quantity);
    if (count === undefined || count > 100000) {
      setQuantityError('Số lượng phải là số nguyên từ 1 đến 100000.');
      return;
    }
    const outcome = await flow.scan(box.raw, box.source, count);
    if (outcome.accepted || outcome.requiresInput) setBox(undefined);
    else setQuantityError(outcome.message);
  }

  const pendingLabel =
    journal?.pending.command === 'SCAN'
      ? `quét mã ${journal.pending.body.code_value}`
      : journal
      ? `gỡ ${journal.pending.label}`
      : '';
  const pendingNotice = journal ? (
    <P04Info
      title="Chưa rõ kết quả lần gửi trước"
      actions={
        state.journalForeign && journal.pending.command !== 'POST' ? (
          <P04Action
            label="Xem mã trên phiếu"
            compact
            loading={state.reading}
            onPress={() => run(flow.releaseForeign())}
          />
        ) : (
          <P04Action
            label="Kiểm tra lại"
            compact
            loading={state.writing}
            onPress={() => run(flow.resolvePending())}
          />
        )
      }
    >
      {journal.pending.command === 'POST'
        ? `Lệnh ${journal.pending.label} chưa có phản hồi. Bấm Kiểm tra lại để đọc trạng thái phiếu; app không gửi lại lệnh này.`
        : state.journalForeign
        ? `Lệnh ${pendingLabel} được gửi ở phiên hoặc ca trước nên không gửi lại. Hãy đối chiếu bằng danh sách mã trên phiếu.`
        : `Lệnh ${pendingLabel} chưa có phản hồi. Phiếu tạm dừng nhận mã mới để không cộng trùng.`}
    </P04Info>
  ) : null;
  const overlays = (
    <>
      <Dialog
        visible={!!state.notice && !box}
        title="Thông báo"
        message={state.notice}
        dismissOnBackdrop={false}
        onDismiss={flow.dismissNotice}
      >
        <P04Action label="Đã hiểu" onPress={flow.dismissNotice} />
      </Dialog>
      {posting && document && (
        <PostStockDialog
          title="Ghi nhận nhập kho?"
          message={`${p04DocumentNoLabel(document.documentNo)}: ${
            plannedTotals(document).scanned
          }/${plannedTotals(document).required} sản phẩm vào ${
            document.warehouseName ?? 'kho của phiếu'
          }. Tồn kho sẽ tăng ngay và không sửa lại được trên app.`}
          confirmLabel="Ghi nhận nhập kho"
          reasonLabel={
            plannedTotals(document).complete ? undefined : 'Lý do nhận thiếu'
          }
          maxLength={1000}
          writing={state.writing}
          onClose={() => setPosting(false)}
          onConfirm={reason =>
            run(flow.post(reason).finally(() => setPosting(false)))
          }
        />
      )}
      <Dialog
        visible={!!removing}
        title="Gỡ mã này khỏi phiếu?"
        message={
          removing
            ? `${
                removing.code ?? removing.skuCode ?? 'Mã đã quét'
              } · số lượng ${
                removing.quantity
              }. Số đã quét của dòng hàng sẽ giảm tương ứng.`
            : undefined
        }
        dismissible={!state.writing}
        onDismiss={() => setRemoving(undefined)}
      >
        <P04Action
          label="Gỡ mã"
          loading={state.writing}
          onPress={() => {
            const entry = removing;
            if (entry)
              run(flow.unscan(entry).finally(() => setRemoving(undefined)));
          }}
        />
        <P04Action
          label="Giữ lại"
          secondary
          disabled={state.writing}
          onPress={() => setRemoving(undefined)}
        />
      </Dialog>
      <Sheet
        visible={!!box}
        title="Số lượng trong hộp"
        onDismiss={() => {
          if (!state.writing) setBox(undefined);
        }}
      >
        <Text selectable style={styles.text}>
          {box?.raw}
        </Text>
        <Input
          label="Số lượng thực tế"
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="number-pad"
          errorText={quantityError}
        />
        <P04Action
          label="Xác nhận số lượng"
          loading={state.writing}
          onPress={() => run(confirmBox())}
        />
      </Sheet>
    </>
  );
  const readError = state.readError ? (
    <P04Info
      title="Chưa đọc được dữ liệu"
      actions={
        <P04Action
          label="Thử lại"
          secondary
          compact
          disabled={state.reading}
          onPress={() =>
            run(
              state.step === 'list'
                ? state.list
                  ? flow.loadMore()
                  : flow.openList()
                : state.step === 'entries'
                ? flow.loadEntries()
                : document
                ? flow.reload()
                : flow.openList(),
            )
          }
        />
      }
    >
      {state.readError}
    </P04Info>
  ) : null;

  if (state.step === 'scan' && document) {
    const totals = plannedTotals(document);
    return (
      <BusinessScanScreen
        key={document.id}
        title="Nhập kho"
        documentName={p04DocumentNoLabel(document.documentNo)}
        sessionLabel="Phiếu nhập đang quét"
        layout="board"
        scannedCount={totals.scanned}
        scanPaused={
          !!box || !!journal || !!state.notice || state.writing || state.reading
        }
        p04Context={{
          documentRef: p04DocumentNoLabel(document.documentNo),
          typeLabel: 'Nhận hàng theo phiếu',
          warehouseName: document.warehouseName ?? undefined,
          codes: state.attempts
            .filter(item => item.kind === 'valid')
            .map(item => ({
              raw: item.raw,
              sku: item.sku,
              quantity: item.quantity,
              at: item.at,
            })),
          attempts: state.attempts,
          processing: state.writing,
          ownerNotice: !!state.notice || !!journal,
          viewState: view,
          onViewChange: patch => setView(old => ({ ...old, ...patch })),
          receipt: {
            required: totals.required,
            scanned: totals.scanned,
            complete: totals.complete,
            notices: (
              <>
                {pendingNotice}
                {readError}
                {overlays}
              </>
            ),
          },
        }}
        onScan={(raw, source) => scan(raw, source as PlannedScanSource)}
        onBack={back}
        onDone={flow.check}
      />
    );
  }

  let title = 'Nhận hàng theo phiếu',
    content: React.ReactNode,
    footer: React.ReactNode;
  if (state.step === 'list') {
    const search = () => run(flow.openList({ keyword: query }));
    footer = (
      <Text style={styles.muted}>
        Phiếu do Web lập sẵn tại kho đang làm việc.
      </Text>
    );
    content = (
      <>
        <Input
          accessibilityLabel="Tìm phiếu nhập"
          placeholder="Mã phiếu…"
          value={query}
          maxLength={200}
          onChangeText={setQuery}
          returnKeyType="search"
          onSubmitEditing={search}
          leftAdornment={<P04Icon name="search" size={20} />}
          rightAdornment={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tìm kiếm phiếu nhập"
              disabled={state.reading}
              onPress={search}
              style={styles.search}
            >
              <Text style={styles.text}>Tìm</Text>
            </Pressable>
          }
        />
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['DRAFT', 'SCANNING'] as const).map(status => (
            <Pressable
              key={status}
              accessibilityRole="tab"
              accessibilityState={{ selected: state.status === status }}
              onPress={() => run(flow.openList({ status }))}
              style={[styles.tab, state.status === status && styles.selected]}
            >
              <Text style={styles.text}>
                {status === 'DRAFT' ? 'Chưa quét' : 'Đang quét'}
              </Text>
            </Pressable>
          ))}
        </View>
        {state.unresolved.map(item => (
          <P04Info
            key={item.id}
            title={`Phiếu ${p04DocumentNoLabel(
              item.documentNo,
            )} còn lệnh chưa rõ kết quả`}
            actions={
              <P04Action
                label="Mở phiếu"
                compact
                secondary
                onPress={() => run(flow.inspect(item.documentId))}
              />
            }
          />
        ))}
        {state.reading && <P04Info title="Đang tải phiếu nhập…" />}
        {readError}
        {state.list?.items.length === 0 && (
          <P04Info
            title={
              state.list.page < state.list.lastPage
                ? 'Chưa thấy phiếu Web nào'
                : 'Không có phiếu Web nào'
            }
          >
            {state.list.hidden > 0
              ? `Đã xem ${state.list.hidden} phiếu nhập tự do. Các phiếu đó nằm ở mục Nhập tự do.`
              : 'Phiếu cần có danh sách hàng do Web lập sẵn.'}
          </P04Info>
        )}
        {state.list?.items.map(item => {
          const totals = plannedTotals(item),
            label = p04DocumentNoLabel(item.documentNo);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Xem phiếu ${label}`}
              onPress={() => run(flow.inspect(item.id))}
              style={[styles.card, styles.row]}
            >
              <View style={styles.icon}>
                <P04Icon name="down" size={24} color={ink.ink} />
              </View>
              <View style={styles.grow}>
                <Text style={styles.title}>{label}</Text>
                {!!item.sourceReference && (
                  <Text style={styles.text}>{item.sourceReference}</Text>
                )}
                <Text style={styles.muted}>
                  {`${item.lines.length} dòng hàng · Đã quét ${totals.scanned}/${totals.required}`}
                </Text>
                <Text style={styles.muted}>{time(item.createdAt)}</Text>
                {item.expired && (
                  <Text style={[styles.muted, styles.short]}>Đã quá hạn</Text>
                )}
              </View>
              <P04Icon name="chevron-right" size={18} />
            </Pressable>
          );
        })}
        {!!state.list && state.list.page < state.list.lastPage && (
          <P04Action
            label={state.list.items.length ? 'Tải thêm phiếu' : 'Tìm tiếp'}
            secondary
            loading={state.reading}
            onPress={() => run(flow.loadMore())}
          />
        )}
      </>
    );
  } else if (state.step === 'entries') {
    title = 'Mã đã quét';
    footer = (
      <P04Action
        label="Quay lại phiếu"
        secondary
        disabled={state.writing}
        onPress={flow.backToDetail}
      />
    );
    content = (
      <>
        {document && <Summary document={document} />}
        {pendingNotice}
        {state.reading && <P04Info title="Đang tải mã đã quét…" />}
        {readError}
        {state.entries?.items.length === 0 && (
          <P04Info title="Phiếu chưa có mã nào" />
        )}
        {state.entries?.items.map(entry => {
          const code = entry.code ?? entry.skuCode ?? 'Chưa có mã';
          return (
            <View key={entry.id} style={[styles.card, styles.row]}>
              <View style={styles.grow}>
                <Text selectable style={styles.title}>
                  {code}
                </Text>
                <Text style={styles.text}>
                  {entry.skuName ?? entry.skuCode ?? 'Chưa có tên hàng'}
                </Text>
                <Text style={styles.muted}>
                  {`Số lượng ${entry.quantity}${
                    entry.unit ? ` ${entry.unit}` : ''
                  } · ${time(entry.createdAt)}`}
                </Text>
              </View>
              <P04Action
                label="Gỡ"
                accessibilityLabel={`Gỡ mã ${code}`}
                compact
                secondary
                disabled={
                  state.reading ||
                  state.writing ||
                  !!journal ||
                  !document?.canContinue
                }
                onPress={() => setRemoving(entry)}
              />
            </View>
          );
        })}
        {!!state.entries && state.entries.lastPage > 1 && (
          <View style={styles.row}>
            <P04Action
              label="Trước"
              compact
              secondary
              style={styles.grow}
              disabled={state.reading || state.entries.page <= 1}
              onPress={() => run(flow.loadEntries(state.entries!.page - 1))}
            />
            <P04Action
              label="Sau"
              compact
              secondary
              style={styles.grow}
              disabled={
                state.reading || state.entries.page >= state.entries.lastPage
              }
              onPress={() => run(flow.loadEntries(state.entries!.page + 1))}
            />
          </View>
        )}
      </>
    );
  } else {
    const checking = state.step === 'check',
      done = state.step === 'done',
      totals = document && plannedTotals(document),
      canScan = !!document?.canContinue && !journal && !state.reading,
      canPost = canScan && !!totals?.scanned && !state.writing;
    title = done
      ? 'Đã nhập kho'
      : checking
      ? 'Kiểm tra phiếu nhận'
      : 'Chi tiết phiếu nhập';
    footer = (
      <View style={styles.footer}>
        {state.step === 'done' ? (
          <P04Action
            label="Về danh sách phiếu"
            disabled={state.writing}
            onPress={() => run(flow.openList({ status: 'SCANNING' }))}
          />
        ) : checking ? (
          <P04Action
            label="Ghi nhận nhập kho"
            disabled={!canPost}
            onPress={() => setPosting(true)}
          />
        ) : totals?.complete && document?.canContinue ? (
          <P04Action
            label="Kiểm tra phiếu"
            disabled={!!journal || state.reading}
            onPress={flow.check}
          />
        ) : (
          <P04Action
            label={totals?.scanned ? 'Quét tiếp' : 'Bắt đầu quét'}
            disabled={!canScan}
            onPress={flow.startScan}
          />
        )}
        <View style={styles.row}>
          {checking && !totals?.complete && (
            <P04Action
              label="Quét tiếp"
              compact
              secondary
              style={styles.grow}
              disabled={!canScan}
              onPress={flow.startScan}
            />
          )}
          <P04Action
            label="Xem mã đã quét"
            compact
            secondary
            style={styles.grow}
            disabled={!document || state.reading || state.writing}
            onPress={() => run(flow.loadEntries())}
          />
        </View>
        {checking && (
          <P04Action
            label="Kết thúc quét"
            compact
            secondary
            disabled={!document || !!journal || state.writing}
            onPress={() => run(flow.openList({ status: 'SCANNING' }))}
          />
        )}
      </View>
    );
    content = (
      <>
        {state.reading && <P04Info title="Đang đọc phiếu nhập…" />}
        {readError}
        {pendingNotice}
        {document && (
          <>
            {done && (
              <P04Info title="Đã ghi nhận nhập kho">
                {`${totals!.scanned} sản phẩm đã vào tồn kho.`}
              </P04Info>
            )}
            <Summary document={document} />
            {checking && (
              <P04Info
                title={
                  totals!.complete
                    ? 'Đã quét đủ theo phiếu'
                    : `Còn thiếu ${totals!.remaining}`
                }
              >
                {totals!.complete
                  ? 'Hàng chưa vào tồn kho. Bấm Ghi nhận nhập kho để tăng tồn.'
                  : 'Có thể quét tiếp, kết thúc để làm sau, hoặc ghi nhận nhập thiếu kèm lý do.'}
              </P04Info>
            )}
            {!document.canContinue && !done && (
              <P04Info title="Phiếu không còn nhận quét">
                {document.status === 'POSTED'
                  ? 'Phiếu đã được ghi nhận nhập kho.'
                  : document.expired
                  ? 'Phiếu nháp đã quá hạn. Nhờ người lập phiếu kiểm tra trên Web.'
                  : 'Kiểm tra trạng thái phiếu và kho trên Web.'}
              </P04Info>
            )}
            {document.lines.map(line => (
              <LineCard key={line.id} line={line} />
            ))}
          </>
        )}
      </>
    );
  }
  return (
    <>
      <P04Frame
        key={state.step}
        assetPack
        appearance="warehouse"
        title={title}
        onBack={back}
        footer={footer}
      >
        {content}
      </P04Frame>
      {overlays}
    </>
  );
}
