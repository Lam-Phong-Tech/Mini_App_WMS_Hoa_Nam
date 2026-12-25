import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import {HN_UI} from '../../theme/uiKitV3';
import {P04Text as Text} from './P04Text';
import React, {useState} from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import {P04Icon} from './P04Icon';
import {Dialog} from '../../ui/Dialog';
import {P04Frame, P04Action, P04Info, P04Row} from './P04Frame';
import type {P04ViewState} from './p04View';
import {formatP04DateTime} from './p04Date';
import {P04ReadableText} from './P04ReadableText';
import {WaitingWebSteps} from './WaitingWebSteps';

export type InboundResultOutcome = 'posted' | 'queued' | 'failed' | 'reconcile';
export interface InboundResultScreenProps {
  documentName: string;
  documentRef: string;
  /** Accepted item quantity from the saved snapshot; not the raw-code count. */
  quantity?: number | null;
  /** Accepted code count, separate from the item/BOX quantity. */
  codeCount?: number;
  outcome: InboundResultOutcome;
  reason?: string;
  warehouseName?: string;
  /** Display name from the saved supplier binding; absent/null stays unknown. */
  supplierName?: string | null;
  /** The original server draft/document creation timestamp, never sentAt/now. */
  createdAt?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  sentAt?: string;
  postedOnWeb?: boolean;
  viewState?: P04ViewState;
  onViewChange?: (patch: P04ViewState) => void;
  onHome: () => void;
  onNext: () => void;
  onDocument?: () => void;
  onHistory?: () => void;
}
const s = StyleSheet.create({
  content: {paddingHorizontal: 2, paddingTop: 8, paddingBottom: 10, gap: 0},
  hero: {alignItems: 'center', paddingTop: 4, paddingBottom: 14, gap: 10},
  monitor: {width: 48, height: 48, borderRadius: 12, backgroundColor: SCANNER_REFERENCE_COLORS.waiting.inboundIconSurface, alignItems: 'center', justifyContent: 'center'},
  warningMark: {width: 48, height: 48, borderRadius: 12, backgroundColor: HN_UI.warningSoft, alignItems: 'center', justifyContent: 'center'},
  title: {fontFamily:Platform.OS==="web"?"Public Sans":undefined,fontSize: 21, lineHeight: 28, textAlign: 'center', fontWeight: '600', color: SCANNER_REFERENCE_COLORS.waiting.ink,marginTop:4},
  description: {fontFamily:Platform.OS==="web"?"Public Sans":undefined,color: SCANNER_REFERENCE_COLORS.waiting.muted, fontSize: 14, lineHeight: 20, textAlign: 'center'},
  summary: {paddingHorizontal: 14,paddingVertical:4, borderWidth: 1, borderColor: SCANNER_REFERENCE_COLORS.waiting.line, borderRadius: 12, backgroundColor: HN_UI.surface},
  summaryRow: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10},
  separator: {borderBottomWidth: 1, borderBottomColor: HN_UI.border},
  label: {fontFamily:Platform.OS==="web"?"Public Sans":undefined,width: 112, flexShrink: 1, minWidth: 0, fontSize: 13.5, lineHeight: 19, color: SCANNER_REFERENCE_COLORS.waiting.muted},
  valueContainer: {flex: 1, minWidth: 0},
  value: {fontFamily:Platform.OS==="web"?"Public Sans":undefined,fontSize: 13.5, lineHeight: 19, textAlign: 'right', color: SCANNER_REFERENCE_COLORS.waiting.ink, fontWeight: '600'},
  pills: {flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8},
  pill: {flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, backgroundColor: HN_UI.warningSoft, paddingHorizontal: 10, paddingVertical: 6},
  status: {fontSize: 12.5, lineHeight: 18, fontWeight: '600', color: HN_UI.warning},
  postedPill: {backgroundColor: HN_UI.successSoft},
  postedStatus: {color: HN_UI.success},
  action: {minHeight: 52, borderRadius: 10},
  secondaryActions: {flexDirection: 'row', gap: 6},
  secondaryAction: {flex: 1, minWidth: 0, paddingHorizontal: 6},
  notice: {marginTop:12,padding: 12, borderRadius: 12, backgroundColor: SCANNER_REFERENCE_COLORS.waiting.noticeSurface},
  noticeText: {fontFamily:Platform.OS==="web"?"Public Sans":undefined,fontSize: 13, lineHeight: 19, color: SCANNER_REFERENCE_COLORS.waiting.noticeInk},
  errors: {gap: 4},
});
const knownText = (value: string | null | undefined) =>
  typeof value === 'string' && value.trim().length > 0 ? value : 'Chưa xác minh';

export function InboundResultScreen({
  documentName, documentRef, codeCount, outcome, reason, warehouseName,
  sentAt, postedOnWeb = false,
  viewState, onViewChange, onHome, onNext, onDocument, onHistory,
}: InboundResultScreenProps): React.ReactElement {
  const [dependency, setDependency] = useState(false);
  // "posted" is the existing owner outcome for a confirmed RECORD receipt. It
  // does not mean Post Receipt; only postedOnWeb can confirm that later state.
  const success = outcome === 'posted';
  const presentation = {
    posted: {
      title: postedOnWeb ? 'Phiếu nhập đã ghi sổ' : 'Đã gửi phiếu nhập',
      body: postedOnWeb
        ? 'Phiếu nhập kho đã được ghi sổ trên Web.'
        : 'Phiếu nhập kho đã được tạo và gửi duyệt thành công. Phiếu đang chờ xử lý trên Web.',
      status: postedOnWeb ? 'Đã ghi sổ trên Web' : 'Chờ xử lý trên Web',
    },
    queued: {title: 'Phiếu chưa được gửi', body: 'Dữ liệu vẫn được giữ trên thiết bị. Chưa xác nhận Web đã nhận.', status: 'Chờ gửi — chưa xác nhận'},
    failed: {title: 'Web từ chối phiếu nhập', body: 'Dữ liệu được giữ nguyên để kiểm tra.', status: 'Bị từ chối — chưa tạo phiếu'},
    reconcile: {title: 'Cần kiểm tra kết quả gửi', body: 'Chưa xác định Web đã ghi nhận hay chưa. Giữ nguyên phiếu và yêu cầu để đối chiếu.', status: 'UNKNOWN — cần đối chiếu'},
  }[outcome];
  const rows = [
    {key: 'number', label: 'Mã phiếu', value: knownText(documentRef)},
    {key: 'warehouse', label: 'Kho', value: knownText(warehouseName)},
    {key: 'recorded', label: 'Đã ghi nhận', value: typeof codeCount === 'number' && Number.isSafeInteger(codeCount) && codeCount >= 0 ? `${codeCount} mã` : 'Chưa xác minh'},
    {key: 'sent', label: 'Thời gian gửi', value: formatP04DateTime(sentAt) ?? 'Chưa xác minh'},
  ];
  return (
    <P04Frame
      assetPack
      title={success ? 'Đã gửi phiếu' : 'Nhập kho'}
      onBack={onHome}
      initialScrollY={viewState?.scroll?.[4]}
      onScrollPositionChange={y => onViewChange?.({scroll: {4: y}})}
      contentStyle={success ? s.content : undefined}
      footer={success ? (
        <>
          <P04Action label={`Xem phiếu ${documentRef}`} accessibilityLabel={`Xem phiếu ${documentRef}`}
            onPress={onDocument ?? (() => setDependency(true))}
            style={s.action}/>
          <View style={s.secondaryActions}>
            <P04Action label="Nhập lượt mới" onPress={onNext} secondary compact style={s.secondaryAction}/>
            <P04Action label="Xem lịch sử" onPress={onHistory ?? (()=>setDependency(true))} secondary compact style={s.secondaryAction}/>
            <P04Action label="Trang chủ" onPress={onHome} secondary compact style={s.secondaryAction}/>
          </View>
        </>
      ) : (
        <>
          {outcome === 'failed' && <P04Action label="Nhập lượt mới" onPress={onNext} secondary/>}
          <P04Action label="Trang chủ" onPress={onHome} secondary/>
        </>
      )}
    >
      <View style={s.hero}>
        {success ? (
          <View style={s.monitor} testID="p04-result-success-monitor">
            <P04Icon name="monitor" color={SCANNER_REFERENCE_COLORS.waiting.inboundIconInk} size={28}/>
          </View>
        ) : <View style={s.warningMark}><P04Icon name="alert" color={HN_UI.warning} size={28}/></View>}
        <Text style={s.title}>{presentation.title}</Text>
        {success ? <>
          <WaitingWebSteps postedOnWeb={postedOnWeb}/>
          <Text style={s.description}>{postedOnWeb ? 'Đã ghi sổ trên Web.' : 'Chưa ghi sổ · Chưa đổi tồn.'}</Text>
        </> : <Text style={s.description}>{presentation.body}</Text>}
      </View>
      {success ? (
        <View style={s.summary} testID="p04-result-summary">
          {rows.map(row => (
            <View key={row.key} testID={`p04-result-row-${row.key}`} style={[s.summaryRow, row.key !== 'sent' && s.separator]}>
              <Text style={s.label}>{row.label}</Text>
              <View style={s.valueContainer}>
                <P04ReadableText value={row.value} label={row.label} textStyle={s.value}/>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={s.errors}>
          <P04Row label="Yêu cầu đang giữ" value={documentRef}/>
          <P04Row icon="home" label="Kho" value={warehouseName ?? 'Chưa xác minh'}/>
          <P04Row icon="box" label="Đã ghi nhận" value="Chưa xác nhận"/>
          <P04Row icon="clock" label="Thời gian gửi" value={formatP04DateTime(sentAt) ?? 'Chưa xác minh'}/>
          <P04Row label="Tên phiếu" value={documentName}/>
          <P04Row label="Trạng thái" value={presentation.status}/>
        </View>
      )}
      {success && <View style={s.notice}><Text style={s.noticeText}>{postedOnWeb ? 'Phiếu đã được ghi sổ thành công trên Web.' : 'Tồn kho chỉ cập nhật sau khi phiếu được ghi sổ thành công trên Web.'}</Text></View>}
      {!!reason && !success && <P04Info title="Thông tin đối chiếu">{reason}</P04Info>}
      <Dialog visible={dependency} title="Chưa kết nối chức năng"
        message={`Chưa có đích xem chứng từ cho phiếu ${documentRef}. Thông tin phiếu vẫn được giữ.`}
        onDismiss={() => setDependency(false)}>
        <P04Action label="Đóng" onPress={() => setDependency(false)}/>
      </Dialog>
    </P04Frame>
  );
}
