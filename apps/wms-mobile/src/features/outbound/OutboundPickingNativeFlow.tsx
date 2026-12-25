import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useHardwareBack } from '../../app/useHardwareBack';
import {
  formatDocumentTimestamp,
  parseDocumentTimestamp,
} from '../../services/wms/documentTimestamps';
import type {
  PickingDocument,
  PickingEntry,
  PickingLine,
  PickingSource,
} from '../../services/wms/outboundPicking';
import { getAppStorage } from '../../storage/storage';
import { OPERATION_PALETTE } from '../../theme/operationPalette';
import { HN_UI } from '../../theme/uiKitV3';
import { Dialog } from '../../ui/Dialog';
import { PostStockDialog } from '../../ui/PostStockDialog';
import { Input } from '../../ui/Input';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import { P04Action, P04Frame, P04Info } from '../inbound/P04Frame';
import { P04Icon } from '../inbound/P04Icon';
import type { P04ViewState } from '../inbound/p04View';
import { BusinessScanScreen } from '../scan/BusinessScanScreen';
import {
  closedReason,
  canPostShort,
  createPickingFlow,
  pendingCode,
  pickingTotals,
  type PickingFlow as Flow,
  type PickingState,
} from './outboundPickingFlow';

const ink = OPERATION_PALETTE.outbound;
/** Số dòng hàng hiện sẵn trên màn quét; phần còn lại mở bằng một nút. */
const LINES_SHOWN = 4;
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
  touch: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: { gap: 4 },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: HN_UI.border,
  },
  footer: { gap: 8 },
});
const time = (value: string | null) =>
  formatDocumentTimestamp(parseDocumentTimestamp(value ?? undefined), {
    seconds: true,
  });
const numberLabel = (value: string | null) => value ?? 'Chưa có số phiếu';
const lineName = (line: PickingLine) =>
  line.skuName ?? line.skuCode ?? 'Chưa có tên hàng';
/** Phiếu từ chứng từ bán hàng được ghi sổ thiếu khi có lý do; nguồn khác thì không. */
function shortRule({ origin }: PickingDocument): string {
  if (!origin)
    return 'Chưa đọc được nguồn của phiếu; hỏi người phụ trách trên Web trước khi giao thiếu.';
  return origin.salesInvoiceNo
    ? 'Nếu không còn hàng để soạn, có thể xác nhận xuất thiếu kèm lý do.'
    : 'Phiếu này chỉ xác nhận xuất được khi mọi dòng hàng đã đủ.';
}
function shortage(line: PickingLine): string {
  const missing = line.planned - line.scanned;
  if (missing === 0) return 'Đã đủ';
  return missing > 0 ? `Còn thiếu ${missing}` : `Vượt ${-missing}`;
}

function LineCard({ line }: { line: PickingLine }) {
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{lineName(line)}</Text>
      <Text selectable style={styles.text}>
        SKU: {line.skuCode ?? 'Chưa có mã'}
      </Text>
      {!!line.note && <Text style={styles.text}>{line.note}</Text>}
      <Text style={styles.muted}>
        {`Cần xuất: ${line.planned} · Đã soạn: ${line.scanned}`}
      </Text>
      <Text
        style={[
          styles.text,
          line.scanned === line.planned ? styles.done : styles.short,
        ]}
      >
        {shortage(line)}
      </Text>
    </View>
  );
}
function LineProgress({ lines }: { lines: readonly PickingLine[] }) {
  const [all, setAll] = useState(false);
  // Dòng còn thiếu lên trước, để người soạn biết phải lấy gì tiếp.
  const sorted = [
      ...lines.filter(line => line.scanned !== line.planned),
      ...lines.filter(line => line.scanned === line.planned),
    ],
    shown = all ? sorted : sorted.slice(0, LINES_SHOWN);
  return (
    <View style={styles.progress} testID="picking-line-progress">
      {shown.map(line => (
        <View key={line.id} style={styles.progressRow}>
          <View style={styles.grow}>
            <Text numberOfLines={1} style={styles.text}>
              {lineName(line)}
            </Text>
            {!!line.skuName && !!line.skuCode && (
              <Text numberOfLines={1} style={styles.muted}>
                {line.skuCode}
              </Text>
            )}
          </View>
          <Text
            style={[
              styles.text,
              line.scanned === line.planned ? styles.done : styles.short,
            ]}
          >
            {`${line.scanned}/${line.planned}`}
          </Text>
        </View>
      ))}
      {lines.length > LINES_SHOWN && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAll(value => !value)}
          style={styles.touch}
        >
          <Text style={styles.text}>
            {all ? 'Thu gọn' : `Xem đủ ${lines.length} dòng hàng`}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
function Summary({ document }: { document: PickingDocument }) {
  const totals = pickingTotals(document);
  return (
    <View style={styles.card}>
      <Text selectable style={styles.title}>
        {numberLabel(document.documentNo)}
      </Text>
      {!!document.origin?.salesInvoiceNo && (
        <Text selectable style={styles.text}>
          Chứng từ bán hàng: {document.origin.salesInvoiceNo}
        </Text>
      )}
      <Text style={styles.text}>
        Người nhận: {document.recipient ?? 'Chưa có trên phiếu'}
      </Text>
      {!!document.phone && (
        <Text selectable style={styles.text}>
          Điện thoại: {document.phone}
        </Text>
      )}
      {!!document.address && (
        <Text style={styles.text}>Địa chỉ: {document.address}</Text>
      )}
      <Text style={styles.text}>
        Kho xuất: {document.warehouseName ?? 'Chưa có tên kho trên phiếu'}
      </Text>
      {!!document.note && (
        <Text style={styles.text}>Ghi chú: {document.note}</Text>
      )}
      <Text style={styles.muted}>Lập lúc {time(document.createdAt)}</Text>
      <Text style={[styles.text, totals.complete ? styles.done : styles.short]}>
        {`Đã soạn ${totals.scanned}/${totals.required}${
          totals.complete ? ' · Đã đủ' : ` · Còn thiếu ${totals.remaining}`
        }`}
      </Text>
    </View>
  );
}

export interface OutboundPickingNativeFlowProps {
  onExit: () => void;
  /** Chỉ test truyền vào; app dùng dịch vụ, bộ nhớ và ca thật. */
  createFlow?: (onChange: (state: PickingState) => void) => Flow;
}

export function OutboundPickingNativeFlow({
  onExit,
  createFlow,
}: OutboundPickingNativeFlowProps): React.ReactElement {
  const [, render] = useState(0);
  const owner = useRef<Flow | null>(null);
  if (!owner.current) {
    const onChange = () => render(value => value + 1);
    owner.current = createFlow
      ? createFlow(onChange)
      : createPickingFlow({ onChange });
  }
  const flow = owner.current,
    state = flow.snapshot();
  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState<PickingEntry>();
  const [posting, setPosting] = useState(false);
  const [view, setView] = useState<P04ViewState>({});
  const [hasOldDraft] = useState(() => {
    const drafts = getAppStorage().getObject<unknown>('workflow.drafts.v1');
    return (
      Array.isArray(drafts) &&
      drafts.some(
        draft => draft?.kind === 'outbound' && draft?.status === 'DRAFT',
      )
    );
  });
  useEffect(() => {
    flow.openList().catch(() => undefined);
    return () => flow.dispose();
  }, [flow]);

  const { document, journal, carton } = state;
  const run = (work: Promise<unknown>) => {
    work.catch(() => undefined);
  };
  const back = () => {
    if (state.writing) return;
    if (carton) return flow.dismissCarton();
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

  const command = journal?.pending.command,
    pendingLabel = journal
      ? `${
          command === 'SCAN'
            ? 'quét mã'
            : command === 'CARTON'
            ? 'đưa thùng'
            : 'gỡ'
        } ${pendingCode(journal)}`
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
        visible={!!state.notice && !carton}
        title="Thông báo"
        message={state.notice}
        dismissOnBackdrop={false}
        onDismiss={flow.dismissNotice}
      >
        <P04Action label="Đã hiểu" onPress={flow.dismissNotice} />
      </Dialog>
      {posting && document && (
        <PostStockDialog
          title="Xác nhận xuất kho?"
          message={`${numberLabel(document.documentNo)}: xuất ${
            pickingTotals(document).scanned
          }/${pickingTotals(document).required} sản phẩm khỏi ${
            document.warehouseName ?? 'kho của phiếu'
          }. Tồn kho sẽ giảm ngay và không sửa lại được trên app.`}
          confirmLabel="Xác nhận xuất kho"
          reasonLabel={
            pickingTotals(document).complete ? undefined : 'Lý do xuất thiếu'
          }
          maxLength={500}
          writing={state.writing}
          onClose={() => setPosting(false)}
          onConfirm={reason =>
            run(flow.post(reason).finally(() => setPosting(false)))
          }
        />
      )}
      <Dialog
        visible={!!carton}
        title="Đưa cả thùng vào phiếu?"
        message={
          carton
            ? `Thùng ${carton.code}: ${carton.itemCount} sản phẩm ${
                carton.skuName ?? carton.skuCode ?? ''
              }. Tất cả sẽ được tính là đã soạn.`
            : undefined
        }
        dismissible={!state.writing}
        dismissOnBackdrop={false}
        onDismiss={flow.dismissCarton}
      >
        <P04Action
          label="Đưa cả thùng"
          loading={state.writing}
          onPress={() => run(flow.confirmCarton())}
        />
        <P04Action
          label="Bỏ qua"
          secondary
          disabled={state.writing}
          onPress={flow.dismissCarton}
        />
      </Dialog>
      <Dialog
        visible={!!removing}
        title="Gỡ mã này khỏi phiếu?"
        message={
          removing
            ? `${
                removing.code ?? removing.skuCode ?? 'Mã đã quét'
              }. Số đã soạn của dòng hàng sẽ giảm tương ứng.`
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
              run(flow.unmatch(entry).finally(() => setRemoving(undefined)));
          }}
        />
        <P04Action
          label="Giữ lại"
          secondary
          disabled={state.writing}
          onPress={() => setRemoving(undefined)}
        />
      </Dialog>
    </>
  );
  const retry = () => {
    if (state.step === 'list')
      return state.list ? flow.loadMore() : flow.openList();
    if (state.step === 'entries') return flow.loadEntries();
    return document ? flow.reload() : flow.openList();
  };
  const readError = state.readError ? (
    <P04Info
      title="Chưa đọc được dữ liệu"
      actions={
        <P04Action
          label="Thử lại"
          secondary
          compact
          disabled={state.reading}
          onPress={() => run(retry())}
        />
      }
    >
      {state.readError}
    </P04Info>
  ) : null;

  if (state.step === 'scan' && document) {
    const totals = pickingTotals(document),
      number = numberLabel(document.documentNo);
    return (
      <BusinessScanScreen
        key={document.id}
        title="Xuất kho"
        documentName={number}
        sessionLabel="Phiếu xuất đang soạn"
        layout="board"
        scannedCount={totals.scanned}
        scanPaused={
          !!carton ||
          !!journal ||
          !!state.notice ||
          state.writing ||
          state.reading
        }
        p05Context={{
          documentRef: number,
          documentNumber: document.documentNo,
          typeLabel: 'Soạn hàng theo phiếu',
          warehouseName: document.warehouseName ?? undefined,
          supplierName: document.recipient ?? undefined,
          planned: totals.required,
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
          ownerNotice: !!state.notice || !!journal || !!carton,
          viewState: view,
          onViewChange: patch => setView(old => ({ ...old, ...patch })),
          picking: {
            scanned: totals.scanned,
            progress: <LineProgress lines={document.lines} />,
            onEntries: () => run(flow.loadEntries()),
          },
          notices: (
            <>
              {pendingNotice}
              {readError}
              {overlays}
            </>
          ),
        }}
        onScan={(raw, source) => flow.scan(raw, source as PickingSource)}
        onBack={back}
        onDone={flow.check}
      />
    );
  }

  let title = 'Xuất kho',
    content: React.ReactNode,
    footer: React.ReactNode;
  if (state.step === 'list') {
    const search = () => run(flow.openList({ keyword: query }));
    footer = (
      <Text style={styles.muted}>
        Phiếu do Web lập tại kho đang làm việc. Phiếu chưa quét mã nào sẽ hết
        hạn sau 7 ngày, trừ phiếu từ chứng từ bán hàng.
      </Text>
    );
    content = (
      <>
        <Input
          accessibilityLabel="Tìm phiếu xuất"
          placeholder="Mã phiếu, chứng từ bán hàng, người nhận…"
          value={query}
          maxLength={200}
          onChangeText={setQuery}
          returnKeyType="search"
          onSubmitEditing={search}
          leftAdornment={<P04Icon name="search" size={20} />}
          rightAdornment={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tìm kiếm phiếu xuất"
              disabled={state.reading}
              onPress={search}
              style={styles.touch}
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
                {status === 'DRAFT' ? 'Chưa soạn' : 'Đang soạn'}
              </Text>
            </Pressable>
          ))}
        </View>
        {hasOldDraft && (
          <P04Info title="Bản nháp trước vẫn được giữ">
            Mã trong nháp cũ không tự chuyển sang phiếu đang chọn.
          </P04Info>
        )}
        {state.unresolved.map(item => (
          <P04Info
            key={item.id}
            title={`Phiếu ${numberLabel(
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
        {state.reading && <P04Info title="Đang tải phiếu xuất…" />}
        {readError}
        {state.list?.items.length === 0 && (
          <P04Info
            title={
              state.keyword.trim()
                ? 'Không tìm thấy phiếu phù hợp'
                : state.status === 'DRAFT'
                ? 'Không có phiếu nào chờ soạn'
                : 'Không có phiếu nào đang soạn'
            }
          >
            {state.status === 'DRAFT'
              ? 'Phiếu đã quét ít nhất một mã nằm ở mục Đang soạn.'
              : 'Phiếu chưa quét mã nào nằm ở mục Chưa soạn.'}
          </P04Info>
        )}
        {state.list?.items.map(item => {
          const totals = pickingTotals(item),
            label = numberLabel(item.documentNo);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Xem phiếu ${label}`}
              onPress={() => run(flow.inspect(item.id))}
              style={[styles.card, styles.row]}
            >
              <View style={styles.icon}>
                <P04Icon name="document" size={24} color={ink.ink} />
              </View>
              <View style={styles.grow}>
                <Text style={styles.title}>{label}</Text>
                {!!item.origin?.salesInvoiceNo && (
                  <Text style={styles.text}>
                    {`Chứng từ bán hàng: ${item.origin.salesInvoiceNo}`}
                  </Text>
                )}
                {!!item.recipient && (
                  <Text style={styles.text}>{item.recipient}</Text>
                )}
                <Text style={styles.muted}>
                  {`${item.lines.length} dòng hàng · Đã soạn ${totals.scanned}/${totals.required}`}
                </Text>
                <Text style={styles.muted}>{time(item.createdAt)}</Text>
                {item.expired && (
                  <Text style={[styles.muted, styles.short]}>
                    Đã quá hạn 7 ngày
                  </Text>
                )}
              </View>
              <P04Icon name="chevron-right" size={18} />
            </Pressable>
          );
        })}
        {!!state.list && state.list.page < state.list.lastPage && (
          <P04Action
            label="Tải thêm phiếu"
            secondary
            loading={state.reading}
            onPress={() => run(flow.loadMore())}
          />
        )}
      </>
    );
  } else if (state.step === 'entries') {
    title = 'Mã đã soạn';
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
        {state.reading && <P04Info title="Đang tải mã đã soạn…" />}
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
      totals = document && pickingTotals(document),
      canScan =
        !!document?.canContinue &&
        !journal &&
        !state.reading &&
        !totals?.complete,
      canPost =
        !!document?.canContinue &&
        !journal &&
        !state.reading &&
        !state.writing &&
        !!totals?.scanned &&
        (totals.complete || canPostShort(document));
    title = done
      ? 'Đã xuất kho'
      : checking
      ? 'Kiểm tra phiếu xuất'
      : 'Chi tiết phiếu xuất';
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
            label="Xác nhận xuất kho"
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
            label={totals?.scanned ? 'Soạn tiếp' : 'Bắt đầu soạn'}
            disabled={!canScan}
            onPress={flow.startScan}
          />
        )}
        <View style={styles.row}>
          {checking && !totals?.complete && (
            <P04Action
              label="Soạn tiếp"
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
            label="Kết thúc soạn"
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
        {state.reading && <P04Info title="Đang đọc phiếu xuất…" />}
        {readError}
        {pendingNotice}
        {document && (
          <>
            {done && (
              <P04Info title="Đã xác nhận xuất kho">
                {`${totals!.scanned} sản phẩm đã trừ khỏi tồn kho.${
                  document.shortageReason
                    ? ` Lý do xuất thiếu: ${document.shortageReason}`
                    : ''
                }`}
              </P04Info>
            )}
            <Summary document={document} />
            {checking && document.canContinue && (
              <P04Info
                title={
                  totals!.complete
                    ? 'Đã soạn đủ theo phiếu'
                    : `Còn thiếu ${totals!.remaining}`
                }
              >
                {totals!.complete
                  ? 'Hàng chưa trừ tồn kho. Bấm Xác nhận xuất kho để trừ tồn; nhãn đóng gói in trên Web.'
                  : `Mã đã quét được giữ trên phiếu, có thể soạn tiếp sau ở mục Đang soạn. ${shortRule(
                      document,
                    )}`}
              </P04Info>
            )}
            {!document.canContinue && !done && (
              <P04Info title="Phiếu không còn nhận quét">
                {closedReason(document)}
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
