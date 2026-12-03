import React, {type ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';
import {Box} from '../../ui/Box';
import {HnHomeIcon} from '../../ui/HnHomeIcon';
import {AppIcon} from '../../ui/AppIcon';
import {P08_SESSION_PAINTS as paint} from '../../theme/reference/presenterPaints';
import {P08Badge, P08Text as Text} from './P08Presentation';
import {historyStatus} from './historyPresentation';
import type {P08Batch, P08Event, P08SourceState} from '../../services/wms/p08Types';

const styles = StyleSheet.create({
  root: {gap: 16},
  card: {backgroundColor: paint.surface, borderColor: paint.borderAndDivider, borderRadius: 12, elevation: 0, shadowOpacity: 0},
  header: {flexDirection: 'row', alignItems: 'center', gap: 12},
  icon: {width: 44, height: 44, borderRadius: 12, backgroundColor: paint.sessionIconSurface, alignItems: 'center', justifyContent: 'center'},
  title: {flex: 1, minWidth: 0, color: paint.primaryText, fontWeight: '700'},
  muted: {color: paint.secondaryTextAndIcon},
  metricRow: {flexDirection: 'row', gap: 8},
  metric: {flex: 1, minWidth: 0, alignItems: 'center', gap: 4, padding: 10, borderWidth: 1, borderRadius: 12, borderColor: paint.borderAndDivider, backgroundColor: paint.statSurface},
  metricLabel: {color: paint.secondaryTextAndIcon, textAlign: 'center', fontSize: 12, lineHeight: 17},
  duplicateMetric: {borderColor: paint.statWarningBorder, backgroundColor: paint.statWarningSurface},
  infoRow: {flexDirection: 'row', gap: 10, alignItems: 'center'},
  infoDivider: {paddingBottom: 12, borderBottomWidth: 1, borderColor: paint.borderAndDivider},
  timeCell: {flex: 1, minWidth: 0, gap: 3},
  notice: {padding: 12, borderRadius: 12, borderWidth: 1, borderColor: paint.noticeBorder, backgroundColor: paint.noticeSurface},
  value: {color: paint.primaryText, fontWeight: '700'},
  breakdown: {gap: 8, paddingTop: 12, borderTopWidth: 1, borderColor: paint.borderAndDivider},
  statusRow: {flexDirection: 'row', alignItems: 'flex-start', gap: 12},
  statusLabel: {flex: 1, minWidth: 0, color: paint.primaryText},
  events: {gap: 12},
  event: {gap: 4},
});

/** Only the live batch contract: no fixture defaults or inferred session metadata. */
export function P08LiveSessionPresentation({batch, warehouseName, sourceState, hasMore, loading, hasError, renderEvent}: {
  batch: P08Batch;
  /** Authorized warehouse label from the current read scope, never a fixture. */
  warehouseName?: string;
  sourceState?: P08SourceState;
  hasMore: boolean;
  loading: boolean;
  hasError: boolean;
  renderEvent(event: P08Event): ReactNode;
}) {
  const grouped = new Set<string>([...batch.acceptedStatusValues, ...batch.duplicateStatusValues]);
  const breakdown = Object.entries(batch.statusTotals).filter(([status]) => !grouped.has(status));
  const complete = !loading && !hasError && !hasMore && batch.events.length === batch.total && sourceState === 'INCLUDED';
  const metric = (key: string, label: string, value: number) => (
    <View style={[styles.metric, key === 'duplicate' ? styles.duplicateMetric : null]} testID={'P08.session.metric.' + key}>
      <Text variant="metric" selectable style={styles.value}>{String(value)}</Text>
      <Text variant="caption" style={styles.metricLabel}>{label}</Text>
    </View>
  );
  return <View style={styles.root} testID="P08.session.detail">
    <Box card padding="md" gap="sm" style={styles.card}>
      <View style={styles.header}>
        <View style={styles.icon}><HnHomeIcon name="scan" size={26} color={paint.sessionIcon}/></View>
        <Text variant="cardTitle" style={styles.title}>Phiên quét</Text>
        <P08Badge label="Chưa ghi nhận trạng thái phiên" tone="neutral" style={{maxWidth: '48%'}}/>
      </View>
      <Text variant="caption" style={styles.muted}>Mã định danh nguồn</Text>
      <Text testID="P08.session.id" selectable style={styles.value}>{batch.sessionId}</Text>
    </Box>

    <Box card padding="md" gap="sm" style={styles.card} testID="P08.session.metadata">
      <View style={[styles.infoRow, styles.infoDivider]}>
        <HnHomeIcon name="user" size={20} color={paint.secondaryTextAndIcon}/>
        <View style={{flex: 1, minWidth: 0}}>
          <Text style={styles.value}>Chưa ghi nhận người thực hiện</Text>
          <Text variant="caption" style={styles.muted}>Người thực hiện</Text>
        </View>
      </View>
      <View style={[styles.infoRow, styles.infoDivider]}>
        <AppIcon name="warehouse" size={20} color={paint.secondaryTextAndIcon}/>
        <View style={{flex: 1, minWidth: 0}}>
          <Text style={styles.value}>{warehouseName || 'Chưa ghi nhận kho'}</Text>
          <Text variant="caption" style={styles.muted}>Kho trong phạm vi tra cứu</Text>
        </View>
      </View>
      <View style={styles.metricRow}>
        {['Bắt đầu', 'Kết thúc'].map(label => <View key={label} style={styles.timeCell}>
          <Text variant="caption" style={styles.value}>Chưa ghi nhận</Text>
          <Text variant="caption" style={styles.muted}>{label}</Text>
        </View>)}
      </View>
    </Box>

    <View style={{gap: 12}}>
      <View style={styles.metricRow}>
        {metric('total', 'Tổng lượt quét', batch.total)}
        {metric('accepted', 'Được chấp nhận', batch.accepted)}
        {metric('duplicate', 'Đọc trùng', batch.duplicate)}
      </View>
      {breakdown.length ? <View style={styles.breakdown} testID="P08.session.otherBreakdown">
        <View style={styles.statusRow} testID="P08.session.metric.other">
          <Text variant="caption" style={styles.statusLabel}>Trạng thái khác</Text>
          <Text variant="caption" style={styles.value}>{String(batch.other)}</Text>
        </View>
        <Text variant="caption" style={styles.value}>Chi tiết nhóm trạng thái khác</Text>
        <Text variant="caption" style={styles.muted}>Đã nằm trong tổng phía trên, không cộng thêm.</Text>
        {breakdown.map(([status, count]) => <View key={status} style={styles.statusRow}>
          <Text variant="caption" selectable style={styles.statusLabel}>{status ? historyStatus(status) + ' · ' + status : historyStatus(null)}</Text>
          <Text variant="caption" selectable style={styles.value}>{String(count)}</Text>
        </View>)}
      </View> : null}
    </View>

    <View style={styles.events} testID="P08.session.events">
      <Text variant="cardTitle" style={styles.value}>Hoạt động quét</Text>
      <View testID="P08.session.loaded">
        <Text variant="caption" style={styles.muted}>{`Đã tải ${batch.events.length} / ${batch.total} hoạt động`}</Text>
        {complete ? <Text variant="caption" style={styles.muted}>Đã tải hết theo phản hồi hiện tại.</Text> : null}
        {sourceState === 'PARTIAL' || sourceState === 'UNAVAILABLE'
          ? <Text variant="caption" style={styles.muted}>Nguồn chỉ khả dụng một phần.</Text> : null}
        {hasError ? <Text variant="caption" style={styles.muted}>Đang hiển thị dữ liệu đã tải; chưa cập nhật được nguồn.</Text> : null}
      </View>
      {batch.events.map(event => {
        const actor = typeof event.actorName === 'string' && event.actorName.trim() ? event.actorName.trim() : null;
        return <View key={event.activityId} style={styles.event}>
          {renderEvent(event)}
          <Text variant="caption" style={styles.muted}>{actor ? 'Người thao tác: ' + actor : 'Nguồn chưa cung cấp người thao tác cho hoạt động này.'}</Text>
        </View>;
      })}
      {!loading && !hasError && !batch.events.length ? <Text variant="caption" style={styles.muted}>
        {batch.total === 0 ? 'Chưa có hoạt động được ghi nhận.' : 'Chưa tải được hoạt động của phiên.'}
      </Text> : null}
    </View>
    <View style={styles.notice} testID="P08.session.sourceNotice">
      <Text variant="caption" style={{color: paint.noticeText}}>Nguồn chưa cung cấp mã phiên nghiệp vụ, người quét, thời điểm bắt đầu/kết thúc, trạng thái phiên hoặc chứng từ liên quan.</Text>
      <Text variant="caption" style={{color: paint.noticeText}}>Nguồn không ghi nhận số lượng hàng hóa cho phiên này.</Text>
    </View>
  </View>;
}
