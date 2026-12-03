import { P13_QUEUE_PAINTS } from '../../theme/reference/presenterPaints';
import {HN_UI} from '../../theme/uiKitV3';
import { p13CreatorDirectoryReference, type P13HandoffOwner } from './p13HandoffOwner';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../ui/Text';
import { HnHomeIcon } from '../../ui/HnHomeIcon';
import { HN_HOME, HN_OPERATIONS } from '../../ui/hnHomeTokens';
import { RecordTimeBadge } from '../../ui/RecordTimeBadge';
import { formatDocumentDateCode, extractDocumentTimeSuffix } from '../documents/p12/P12DocumentRow';
import type { WebQueuePage, WebQueueRow } from '../../services/wms/p13WebQueue';
import { availabilityText, fieldText } from '../releasedReads/ReadValue';
import {formatVietnamDate,formatVietnamClock} from '../../time/vietnamTime';
import {
  P13OperationIcon,
  P13ReadableText,
} from './P13NotificationPresentation';

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: HN_UI.border,
    backgroundColor: HN_UI.canvas,
    borderRadius: 12,
    marginBottom: 20,
  },
  bannerHeading: {
    fontSize: 18,
    lineHeight: 27,
    fontWeight: '600',
    color: HN_HOME.ink,
  },
  bannerText: { fontSize: 16, lineHeight: 24, color: HN_UI.textSecondary, marginTop: 6 },
  listBanner: { marginTop: 16, padding: 12, gap: 10, marginBottom: 16 },
  listBannerHeading: { fontSize: 16, lineHeight: 24 },
  listBannerText: { fontSize: 14, lineHeight: 21, marginTop: 4 },
  grow: { flex: 1, minWidth: 0 },
  tabs: {
    flexDirection: 'row',
    padding: 4,
    gap: 6,
    borderRadius: 12,
    backgroundColor: HN_UI.surfaceSunken,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 6,
  },
  selectedTab: { backgroundColor: HN_UI.primary },
  tabText: {
    color: HN_UI.textLink,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  selectedText: { color: HN_UI.onBrand, fontWeight: '600' },
  listTabText: { fontSize: 13, lineHeight: 20 },
  row: {
    padding: 18,
    borderBottomWidth: 1,
    borderColor: HN_HOME.line,
    backgroundColor: HN_UI.surface,
    gap: 16,
    borderRadius:12,
    marginBottom:16,
  },
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  listRow: { padding: 12, gap: 12, marginBottom: 12 },
  listSummary: { gap: 8, alignItems: 'center' },
  listIcon: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  listNumber: { fontSize: 14, lineHeight: 20 },
  listMuted: { fontSize: 12, lineHeight: 18 },
  listStatus: { maxWidth: '43%', flexShrink: 1, marginLeft: 0, paddingHorizontal: 6 },
  listStatusText: { fontSize: 11, lineHeight: 16 },
  number: {
    fontSize: 14.5,
    lineHeight: 21,
    fontWeight: '700',
    color: HN_HOME.ink,
  },
  detailNumber: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
    color: HN_HOME.ink,
  },
  muted: { fontSize: 14, lineHeight: 20, color: HN_HOME.muted, marginTop: 2 },
  status: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: HN_UI.warningSoft,
    flexShrink: 0,
    marginLeft: 6,
  },
  terminal: { backgroundColor: HN_UI.canvas },
  statusText: {
    fontSize: 12,
    lineHeight: 18,
    color: HN_UI.warning,
    fontWeight: '600',
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingTop: 14,
    borderTopWidth: 1,
    borderColor: HN_HOME.line,
  },
  metaCell:{flex:1,minWidth:0,flexDirection:'row',gap:8,alignItems:'flex-start'},
  detailMeta:{gap:8,paddingTop:10},
  detailMetaCell:{flex:1,minWidth:0,gap:5},
  detailMetaDivider:{borderLeftWidth:1,borderLeftColor:HN_HOME.line,paddingLeft:8},
  listMeta:{gap:8,paddingTop:10,minHeight:82},
  listMetaCell:{flex:1,minWidth:0,gap:5},
  listMetaValue:{fontSize:12,lineHeight:18},
  listMetaHint:{fontSize:11,lineHeight:16},
  listCreatorReference:{borderTopWidth:1,borderColor:HN_HOME.line,paddingTop:8,marginTop:8,gap:2,minHeight:51},
  metaCopy:{flex:1,minWidth:0,gap:4},
  creatorReference:{minWidth:0,gap:4},
  metaValue:{fontSize:14,lineHeight:22,color:HN_UI.textPrimary},
  metaHint:{fontSize:12,lineHeight:18,color:HN_UI.textSecondary},
  section: { gap: 12, marginBottom: 24 },
  detailBanner: {padding:12,marginBottom:20},
  detailBannerHeading: {fontSize:14,lineHeight:21},
  detailBannerText: {fontSize:13,lineHeight:19.5},
  title: {
    fontSize: 18,
    lineHeight: 27,
    fontWeight: '600',
    color: HN_HOME.ink,
  },
  field: { fontSize: 16, lineHeight: 24, color: HN_HOME.ink },
  rule: { borderTopWidth: 1, borderColor: HN_HOME.line, paddingTop: 20 },
});
/** Legacy responses remain absent; candidate projection is strictly decoded by the read owner. */
export function P13QueueMetadata({row,owner,detail=false,metadataPending=false,metadataUnavailable=false}:{row:WebQueueRow;owner?:P13HandoffOwner;detail?:boolean;metadataPending?:boolean;metadataUnavailable?:boolean}){
  const day=row.created.supplied?formatVietnamDate(row.created.value):fieldText(row.created);
  const clock=row.created.supplied?formatVietnamClock(row.created.value):'Ngày tạo';
  const projection=row.projection?.available?row.projection:undefined;
  const ownerCreator=owner?.document.queueProjection?.available?owner.document.queueProjection.creator.name:undefined;
  const projectedCreator=projection?.creator.name;
  const creator=ownerCreator?.supplied?ownerCreator:projectedCreator?.supplied||
    (projectedCreator?.supplied===false&&projectedCreator.status!=='NOT_RECORDED')
    ?projectedCreator:ownerCreator??projectedCreator;
  // A recorded creator snapshot and a verified current label have distinct provenance.
  // The list qualifies the current label in its creator cell, never from the viewer or raw aliases.
  const creatorLabel=owner?.document.source.free_text_redacted
    ? 'Được bảo vệ'
    : creator?.supplied
    ? creator.value
    : creator?.status==='REDACTED_PII_PERMISSION'
    ? 'Được bảo vệ'
    : creator?availabilityText(creator.status)
    : owner?.document.ownerProjection?.creator.current_display_name_status==='REDACTED_PII_PERMISSION'?'Được bảo vệ'
    : owner?.document.ownerProjection?.creator.current_display_name_status==='SOURCE_UNAVAILABLE'?'Nguồn tên người tạo tạm thời không khả dụng.'
    : owner?.document.ownerProjection?'Chưa ghi nhận':'—';
  const lineCount=owner?.lineCount??projection?.lineCount??'—';
  const creatorReference=p13CreatorDirectoryReference(row,owner);
  const currentCreatorInMetadata=creatorReference!==null;
  const creatorProtected=owner?.document.source.free_text_redacted||(creator?.supplied===false&&creator.status==='REDACTED_PII_PERMISSION')||
    owner?.document.ownerProjection?.creator.current_display_name_status==='REDACTED_PII_PERMISSION';
  const displayCreatorLabel=currentCreatorInMetadata?creatorReference
    :!detail&&!creator?.supplied&&!creatorProtected&&metadataPending?'Đang tải…'
    :!detail&&!creator?.supplied&&!creatorProtected&&metadataUnavailable?'Chưa xác minh'
    :creatorLabel;

  return <View>
  <View testID="P13.queue.metadata" style={[styles.meta,detail?styles.detailMeta:styles.listMeta]}>
    <View style={[styles.metaCell, detail?[styles.detailMetaCell,{flex:0.75}]:[styles.listMetaCell,{flex:0.75}]]}>
      <HnHomeIcon name="box" size={15} color={HN_UI.textSecondary}/>
      <View style={styles.metaCopy}>
        <Text selectable={detail} style={[styles.metaValue,styles.listMetaValue, { fontWeight: '700' }]}>{String(lineCount)}</Text>
        <Text style={[styles.metaHint,styles.listMetaHint]}>{owner?.metadataReference==='CURRENT_DOCUMENT_REFERENCE'?'Dòng chứng từ hiện tại':'Dòng chứng từ'}</Text>
      </View>
    </View>
    <View style={[styles.metaCell, detail?[styles.detailMetaCell,styles.detailMetaDivider]:styles.listMetaCell]}>
      <HnHomeIcon name="user" size={15} color={HN_UI.textSecondary}/>
      <View style={styles.metaCopy}>
        {detail?<P13ReadableText key={'creator:'+row.key} text={displayCreatorLabel} label={currentCreatorInMetadata?"Tên hiện tại của người tạo":"Người tạo"} testID="P13.queue.creator" lines={2} style={[styles.metaValue,styles.listMetaValue,{fontWeight:'700'}]}/>
          :<Text testID="P13.queue.creator" accessibilityLabel={currentCreatorInMetadata?'Người tạo, tên hiện tại: '+displayCreatorLabel:undefined} numberOfLines={2} ellipsizeMode="tail" style={[styles.metaValue,styles.listMetaValue, { fontWeight: '700' }]}>{displayCreatorLabel}</Text>}
        <Text style={[styles.metaHint,styles.listMetaHint]}>{currentCreatorInMetadata?'Người tạo · hiện tại':'Người tạo'}</Text>
      </View>
    </View>
    <View style={[styles.metaCell, detail?[styles.detailMetaCell,styles.detailMetaDivider,{flex:1.25}]:[styles.listMetaCell,{flex:1.25}]]}>
      <HnHomeIcon name="calendar" size={15} color={HN_UI.textSecondary}/>
      <View style={styles.metaCopy}>
        <Text selectable={detail} style={[styles.metaValue,styles.listMetaValue, { fontWeight: '700' }]}>{day}</Text>
        <Text selectable={detail} style={[styles.metaHint,styles.listMetaHint]}>{clock}</Text>
      </View>
    </View>
  </View>

  </View>;
}
export const P13_HANDOFF_LABELS = {
  WAITING_WEB_POST: 'Chờ xử lý trên Web',
  POSTED: 'Đã ghi sổ',
  CANCELLED: 'Đã hủy',
  UNKNOWN: 'Chưa xác định',
};
const typeLabel = (row: WebQueueRow) =>
  row.target.kind === 'inbound'
    ? 'Phiếu nhập kho'
    : row.target.kind === 'outbound'
    ? 'Phiếu xuất kho'
    : 'Hồ sơ bảo hành';

export function P13WebBanner() {
  return (
    <View style={[styles.banner,styles.listBanner]}>
      <HnHomeIcon name="document" size={24} color={HN_HOME.ink} />
      <View style={styles.grow}>
        <Text style={[styles.bannerHeading,styles.listBannerHeading]}>Xử lý chứng từ trên Web</Text>
        <Text style={[styles.bannerText,styles.listBannerText]}>
          Theo dõi phiếu đã gửi tại Kho Hoa Nam. Việc xử lý và ghi sổ được thực hiện trên Web.
        </Text>
      </View>
    </View>
  );
}
export function P13QueueSourceTabs({
  source,
  page,
  busy,
  onSelect,
}: {
  source: string;
  page?: WebQueuePage;
  busy: boolean;
  onSelect(source: string): void;
}) {
  return (
    <View style={styles.tabs}>
      {[
        ['ALL', 'Tất cả'],
        ['INBOUND', 'Phiếu nhập'],
        ['OUTBOUND', 'Phiếu xuất'],
      ].map(([value, label]) => {
        const facet = page?.facets[value];
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: source === value, disabled: busy }}
            disabled={busy}
            onPress={() => onSelect(value)}
            style={[styles.tab, source === value && styles.selectedTab]}
          >
            <Text
              style={[styles.tabText, styles.listTabText, source === value && styles.selectedText]}
            >
              {label} ({facet?.supplied ? facet.value : '—'})
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
export function P13HandoffBadge({ row, compact=false }: { row: WebQueueRow; compact?:boolean }) {
  const state = row.handoff.supplied ? row.handoff.value.state : null;
  const ink=state==='POSTED'?HN_UI.success:state==='WAITING_WEB_POST'||state==='UNKNOWN'?HN_UI.warning:HN_UI.textSecondary;
  const soft=state==='POSTED'?HN_UI.successSoft:state==='WAITING_WEB_POST'||state==='UNKNOWN'?HN_UI.warningSoft:HN_UI.surfaceSunken;
  return (
    <View
      style={[styles.status,compact&&styles.listStatus,{backgroundColor:soft}]}
    >
      <Text style={[styles.statusText,compact&&styles.listStatusText,{color:ink}]}>
        {state
          ? (row.handoff.supplied?row.handoff.value.current?.label:undefined)??P13_HANDOFF_LABELS[state]
          : row.handoff.supplied
          ? 'Chưa xác định'
          : availabilityText(row.handoff.status)}
      </Text>
    </View>
  );
}
export function P13WebQueueRow({
  row,
  owner,
  metadataUnavailable,
  busy,
  onPress,
}: {
  row: WebQueueRow;
  owner?: P13HandoffOwner;
  metadataUnavailable?: boolean;
  busy: boolean;
  onPress(): void;
}) {
  const number=fieldText(row.number), suffix=extractDocumentTimeSuffix(number);
  const palette=HN_OPERATIONS[row.target.kind];
  const needsSupplement=row.target.kind!=='warranty'&&(!row.projection?.available||
    (!row.projection.creator.name.supplied&&row.projection.creator.name.status==='NOT_RECORDED'&&row.projection.creator.id!==null));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Bàn giao ' + fieldText(row.number)}
      disabled={busy}
      onPress={onPress}
      style={[styles.row,styles.listRow]}
    >
      <View style={[styles.summary,styles.listSummary]}>
        <View style={[styles.listIcon,{backgroundColor:palette.soft}]}>
          <HnHomeIcon name={row.target.kind==='inbound'?'down':row.target.kind==='outbound'?'up':'tool'} size={22} color={palette.ink}/>
        </View>
        <View style={styles.grow}>
          <Text style={[styles.number,styles.listNumber]}>
            {formatDocumentDateCode(number)}
          </Text>
          {suffix?<RecordTimeBadge suffix={suffix} scale={0.9}/>:null}
          <Text style={[styles.muted,styles.listMuted]}>{typeLabel(row)}</Text>
        </View>
        <P13HandoffBadge row={row} compact />
        <HnHomeIcon name="chevron" size={16} color={HN_HOME.ink} />
      </View>
      <P13QueueMetadata row={row} owner={owner} metadataPending={needsSupplement&&!owner&&!metadataUnavailable} metadataUnavailable={metadataUnavailable}/>
    </Pressable>
  );
}
export function P13WebQueueDetail({
  row,
  owner,
  warehouseName,
  onOpenProducts,
}: {
  row: WebQueueRow;
  owner?: P13HandoffOwner;
  warehouseName?: string;
  statusLabel: string;
  onOpenProducts?:()=>void;
}) {
  const number=fieldText(row.number), suffix=extractDocumentTimeSuffix(number);
  const palette=HN_OPERATIONS[row.target.kind];
  const skuCount=owner?.products?.complete&&owner.products.groups.every(group=>group.skuId!==null)
    ?new Set(owner.products.groups.map(group=>group.skuId)).size:null;
  return (
    <>
      <View style={styles.section}>
        <View style={[styles.summary,styles.listSummary]}>
          <View style={[styles.listIcon,{backgroundColor:palette.soft}]}>
            <HnHomeIcon name={row.target.kind==='inbound'?'down':row.target.kind==='outbound'?'up':'tool'} size={22} color={palette.ink}/>
          </View>
          <View style={styles.grow}>
            <Text selectable accessibilityLabel={'Mã chứng từ '+number} style={[styles.detailNumber,styles.listNumber]}>
              {formatDocumentDateCode(number)}
            </Text>
            {suffix?<RecordTimeBadge suffix={suffix} scale={0.9}/>:null}
            <Text style={[styles.muted,styles.listMuted]}>{typeLabel(row)}</Text>
          </View>
          <P13HandoffBadge row={row} compact />
        </View>
        <P13QueueMetadata row={row} owner={owner} detail/>
      </View>
      <View style={styles.section}>
        <View style={styles.summary}>
          <P13OperationIcon kind="documents" />
          <View style={styles.grow}>
            <Text style={styles.muted}>Kho</Text>
            <P13ReadableText
              text={warehouseName ?? 'Chưa có tên kho được xác minh'}
              label="Kho chứng từ"
              lines={2}
              style={[styles.title,styles.listNumber]}
            />
          </View>
        </View>
        <Text style={styles.listMetaHint}>Kho được xác định theo chứng từ và phạm vi truy cập của phiên.</Text>
      </View>
      <View style={[styles.banner,styles.detailBanner]}>
        <View style={styles.grow}>
          <Text style={[styles.bannerHeading,styles.detailBannerHeading]}>
            {row.handoff.supplied
              ? row.handoff.value.current?.label??P13_HANDOFF_LABELS[row.handoff.value.state]
              : availabilityText(row.handoff.status)}
          </Text>
          <Text style={[styles.bannerText,styles.detailBannerText]}>
            {row.handoff.supplied &&
            row.handoff.value.state === 'WAITING_WEB_POST'
              ? 'Phiếu đã gửi, chưa ghi sổ. Tồn kho chỉ cập nhật sau khi ghi sổ thành công trên Web.'
              : 'Mở chứng từ để đối chiếu trạng thái hiện tại. App không thực hiện duyệt hoặc ghi sổ phiếu nhập/xuất.'}
          </Text>
          {row.handoff.supplied && row.handoff.value.current?.versionMatch === false ? (
            <Text style={[styles.bannerText,styles.detailBannerText]}>Phiên bản hiện tại chưa được xác nhận đã gửi. Đối chiếu chứng từ gốc trước khi tiếp tục.</Text>
          ) : null}
        </View>
      </View>
      <View style={styles.section}>
        <Pressable accessibilityRole="button" accessibilityLabel="Xem đầy đủ sản phẩm trong chứng từ gốc" disabled={!onOpenProducts} onPress={onOpenProducts} style={[styles.summary,{minHeight:48,alignItems:'center'}]}>
          <Text style={[styles.title,{flex:1}]}>
            {skuCount===null?'Danh sách hàng hóa':`Danh sách hàng hóa (${skuCount} SKU)`}
          </Text>
          <HnHomeIcon name="chevron" size={20} color={HN_HOME.ink} />
        </Pressable>
        <View style={{ backgroundColor: P13_QUEUE_PAINTS.productTableSurface, borderRadius: 12, padding: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', paddingBottom: 6, borderBottomWidth: 1, borderColor: P13_QUEUE_PAINTS.productTableRule }}>
            <Text style={{ flex: 1.5, fontSize: 13, fontWeight: '600', color: HN_UI.textSecondary }}>SKU</Text>
            <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: HN_UI.textSecondary, textAlign: 'center' }}>Số lượng</Text>
            <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: HN_UI.textSecondary, textAlign: 'right' }}>Đơn vị</Text>
          </View>
          {owner?.products?.groups && owner.products.groups.length > 0 ? (
            owner.products.groups.map(group => (
              <View key={group.key} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
                <Text numberOfLines={1} style={{ flex: 1.5, fontSize: 14, fontWeight: '500', color: HN_HOME.ink }}>
                  {group.code ?? group.name ?? 'SKU'}
                </Text>
                <Text style={{ flex: 1, fontSize: 14, fontWeight: '500', color: HN_HOME.ink, textAlign: 'center' }}>
                  {group.quantity === null ? '—' : String(group.quantity)}
                </Text>
                <Text style={{ flex: 1, fontSize: 14, color: HN_UI.textSecondary, textAlign: 'right' }}>
                  {group.unit ?? '—'}
                </Text>
              </View>
            ))
          ) : row.projection?.available && row.projection.quantities.length > 0 ? (
            row.projection.quantities.map((item, idx) => (
              <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
                <Text numberOfLines={1} style={{ flex: 1.5, fontSize: 14, fontWeight: '500', color: HN_HOME.ink }}>
                  {item.skuId ? item.skuId.slice(0, 10) : 'Theo đơn vị'}
                </Text>
                <Text style={{ flex: 1, fontSize: 14, fontWeight: '500', color: HN_HOME.ink, textAlign: 'center' }}>
                  {`Kế hoạch: ${item.planned ?? '—'} · Đã quét: ${item.scanned ?? '—'}`}
                </Text>
                <Text style={{ flex: 1, fontSize: 14, color: HN_UI.textSecondary, textAlign: 'right' }}>
                  {item.unit ?? '—'}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.muted}>Chưa có dữ liệu danh sách SKU.</Text>
          )}
        </View>
      </View>
      <View style={styles.section}>
        <Text style={styles.title}>Ghi chú</Text>
        <P13ReadableText text={owner?.document.source.free_text_redacted?'Nội dung được bảo vệ theo quyền':owner?.document.note??'—'} label="Ghi chú" testID="P13.queue.note" style={styles.field} />
      </View>
    </>
  );
}
