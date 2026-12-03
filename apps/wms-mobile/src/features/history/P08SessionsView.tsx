import { P08_SESSION_PAINTS } from '../../theme/reference/presenterPaints';
import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { ScannerTextInput as TextInput } from '../../ui/ScannerTextInput';
import { Text } from '../../ui/Text';
import { Button } from '../../ui/Button';
import { AppIcon } from '../../ui/AppIcon';
import { P08ControlIcon } from './P08Presentation';
import {
  formatDocumentDateCode,
  extractDocumentTimeSuffix,
} from '../documents/p12/P12DocumentRow';
import { RecordTimeBadge } from '../../ui/RecordTimeBadge';

export interface P08ScannedItem {
  index: number;
  code: string;
  subtitle: string;
  time: string;
  status: 'VALID' | 'DUPLICATE' | 'ERROR';
}

export interface P08SessionItem {
  id: string;
  type: string;
  category: 'INBOUND' | 'OUTBOUND' | 'SCAN';
  dateDisplay: string;
  startTime: string;
  endTime: string;
  statusBadge: string;
  statusTone: 'amber' | 'green';
  sessionStatus: string;
  doc: string;
  countText: string;
  actor: string;
  warehouse: string;
  total: number;
  accepted: number;
  duplicate: number;
  events: P08ScannedItem[];
}

export const P08_SESSIONS: P08SessionItem[] = [
  {
    id: 'PQ-20260910143000',
    type: 'Xuất linh kiện',
    category: 'OUTBOUND',
    dateDisplay: '10/09/2026 14:30 – 14:45',
    startTime: '10/09/2026 14:30',
    endTime: '10/09/2026 14:45',
    statusBadge: 'Đã xuất',
    statusTone: 'green',
    sessionStatus: 'Hoàn thành',
    doc: 'XLK-20260910143000',
    countText: 'XLK-20260910 · 2 mã · 3 linh kiện',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 2,
    accepted: 2,
    duplicate: 0,
    events: [
      {
        index: 1,
        code: 'LK-20260910-01',
        subtitle: 'XP-420B | SN: LK-20260910-01',
        time: '14:31:00',
        status: 'VALID',
      },
      {
        index: 2,
        code: 'BOX-LK-20260910-02',
        subtitle: 'LK-20260910 | SN: BOX-LK-20260910-02',
        time: '14:33:00',
        status: 'VALID',
      },
    ],
  },
  {
    id: 'PQ-20260910111000',
    type: 'Nhập kho',
    category: 'INBOUND',
    dateDisplay: '10/09/2026 11:10 – 11:25',
    startTime: '10/09/2026 11:10',
    endTime: '10/09/2026 11:25',
    statusBadge: 'Chờ xử lý trên Web',
    statusTone: 'amber',
    sessionStatus: 'Hoàn thành',
    doc: 'PN-20260910111000',
    countText: 'PN-20260910 · 12 mã được ghi nhận',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 12,
    accepted: 12,
    duplicate: 0,
    events: Array.from({ length: 12 }, (_, i) => ({
      index: i + 1,
      code: `HN1234${i + 5}`,
      subtitle: `XP-420B | SN: HN1234${i + 5}`,
      time: `11:${String(10 + i).padStart(2, '0')}:00`,
      status: 'VALID',
    })),
  },
  {
    id: 'PQ-20260909083000',
    type: 'Phiên quét mã',
    category: 'SCAN',
    dateDisplay: '09/09/2026 08:30 – 09:15',
    startTime: '09/09/2026 08:30',
    endTime: '09/09/2026 09:15',
    statusBadge: 'Chờ xử lý trên Web',
    statusTone: 'amber',
    sessionStatus: 'Hoàn thành',
    doc: 'PN-20260909083000',
    countText: 'PN-20260909 · 19 lượt · 18 hợp lệ · 1 trùng',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 19,
    accepted: 18,
    duplicate: 1,
    events: [
      {
        index: 1,
        code: 'HN12345',
        subtitle: 'XP-420B | SN: HN12345',
        time: '08:30:12',
        status: 'VALID',
      },
      {
        index: 2,
        code: 'HN12346',
        subtitle: 'XP-420B | SN: HN12346',
        time: '08:30:28',
        status: 'VALID',
      },
      {
        index: 3,
        code: 'HN12345',
        subtitle: 'XP-420B | SN: HN12345',
        time: '08:31:05',
        status: 'DUPLICATE',
      },
      {
        index: 4,
        code: 'HN12347',
        subtitle: 'XP-420B | SN: HN12347',
        time: '08:31:20',
        status: 'VALID',
      },
      {
        index: 5,
        code: 'NFC-8A2F',
        subtitle: 'TAG-001 | UID: 8A2F',
        time: '08:31:45',
        status: 'VALID',
      },
      ...Array.from({ length: 14 }, (_, i) => ({
        index: i + 6,
        code: `HN${12348 + i}`,
        subtitle: `XP-420B | SN: HN${12348 + i}`,
        time: `08:${String(32 + i).padStart(2, '0')}:00`,
        status: 'VALID' as const,
      })),
    ],
  },
  {
    id: 'PQ-20260914090000',
    type: 'Xuất linh kiện',
    category: 'OUTBOUND',
    dateDisplay: '14/09/2026 09:00 – 10:00',
    startTime: '14/09/2026 09:00',
    endTime: '14/09/2026 10:00',
    statusBadge: 'Đã xuất',
    statusTone: 'green',
    sessionStatus: 'Hoàn thành',
    doc: 'XLK-20260914090000',
    countText: 'XLK-20260914 · 9 lượt · 9 hợp lệ · 0 trùng',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 9,
    accepted: 9,
    duplicate: 0,
    events: Array.from({ length: 9 }, (_, i) => ({
      index: i + 1,
      code: `LK-20260914-${String(i + 1).padStart(2, '0')}`,
      subtitle: `LK-20260914 | SN: LK-${100 + i}`,
      time: `09:${String(10 + i).padStart(2, '0')}:00`,
      status: 'VALID',
    })),
  },
  {
    id: 'PQ-20260915090000',
    type: 'Nhập kho',
    category: 'INBOUND',
    dateDisplay: '15/09/2026 09:00 – 10:00',
    startTime: '15/09/2026 09:00',
    endTime: '15/09/2026 10:00',
    statusBadge: 'Chờ xử lý trên Web',
    statusTone: 'amber',
    sessionStatus: 'Hoàn thành',
    doc: 'PN-20260915090000',
    countText: 'PN-20260915 · 10 lượt · 10 hợp lệ · 0 trùng',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 10,
    accepted: 10,
    duplicate: 0,
    events: Array.from({ length: 10 }, (_, i) => ({
      index: i + 1,
      code: `HN${12370 + i}`,
      subtitle: `XP-420B | SN: HN${12370 + i}`,
      time: `09:${String(10 + i).padStart(2, '0')}:00`,
      status: 'VALID',
    })),
  },
  {
    id: 'PQ-20260916090000',
    type: 'Xuất linh kiện',
    category: 'OUTBOUND',
    dateDisplay: '16/09/2026 09:00 – 10:00',
    startTime: '16/09/2026 09:00',
    endTime: '16/09/2026 10:00',
    statusBadge: 'Đã xuất',
    statusTone: 'green',
    sessionStatus: 'Hoàn thành',
    doc: 'XLK-20260916090000',
    countText: 'XLK-20260916 · 11 lượt · 10 hợp lệ · 1 trùng',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 11,
    accepted: 10,
    duplicate: 1,
    events: Array.from({ length: 11 }, (_, i) => ({
      index: i + 1,
      code: i === 2 ? 'LK-20260916-01' : `LK-20260916-${String(i + 1).padStart(2, '0')}`,
      subtitle: `LK-20260916 | SN: LK-${110 + i}`,
      time: `09:${String(10 + i).padStart(2, '0')}:00`,
      status: i === 2 ? 'DUPLICATE' : 'VALID',
    })),
  },
  {
    id: 'PQ-20260917090000',
    type: 'Nhập kho',
    category: 'INBOUND',
    dateDisplay: '17/09/2026 09:00 – 10:00',
    startTime: '17/09/2026 09:00',
    endTime: '17/09/2026 10:00',
    statusBadge: 'Chờ xử lý trên Web',
    statusTone: 'amber',
    sessionStatus: 'Hoàn thành',
    doc: 'PN-20260917090000',
    countText: 'PN-20260917 · 12 lượt · 12 hợp lệ · 0 trùng',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 12,
    accepted: 12,
    duplicate: 0,
    events: Array.from({ length: 12 }, (_, i) => ({
      index: i + 1,
      code: `HN${12380 + i}`,
      subtitle: `XP-420B | SN: HN${12380 + i}`,
      time: `09:${String(10 + i).padStart(2, '0')}:00`,
      status: 'VALID',
    })),
  },
  {
    id: 'PQ-20260918090000',
    type: 'Xuất linh kiện',
    category: 'OUTBOUND',
    dateDisplay: '18/09/2026 09:00 – 10:00',
    startTime: '18/09/2026 09:00',
    endTime: '18/09/2026 10:00',
    statusBadge: 'Đã xuất',
    statusTone: 'green',
    sessionStatus: 'Hoàn thành',
    doc: 'XLK-20260918090000',
    countText: 'XLK-20260918 · 13 lượt · 13 hợp lệ · 0 trùng',
    actor: 'Minh Anh',
    warehouse: 'Kho Hoa Nam',
    total: 13,
    accepted: 13,
    duplicate: 0,
    events: Array.from({ length: 13 }, (_, i) => ({
      index: i + 1,
      code: `LK-20260918-${String(i + 1).padStart(2, '0')}`,
      subtitle: `LK-20260918 | SN: LK-${120 + i}`,
      time: `09:${String(10 + i).padStart(2, '0')}:00`,
      status: 'VALID',
    })),
  },
];

export function P08SessionDetailView({
  session,
  operatorName = 'Minh Anh',
  warehouseName = 'Kho Hoa Nam',
  onOpenSessionList,
  allCodesExpanded,
  onToggleExpand,
}: {
  session: P08SessionItem;
  operatorName?: string;
  warehouseName?: string;
  onOpenSessionList(): void;
  allCodesExpanded: boolean;
  onToggleExpand(): void;
}) {
  const scannedItems = allCodesExpanded
    ? session.events
    : session.events.slice(0, 5);

  const displayCode = formatDocumentDateCode(session.id);
  const timeSuffix = extractDocumentTimeSuffix(session.id, session.startTime);

  return (
    <View style={styles.detailContainer}>
      {/* Card 1: Session Hero Card */}
      <View style={styles.sessionHeroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.sessionPurpleIcon}>
            <AppIcon name="scan" size={24} color={P08_SESSION_PAINTS.sessionIcon} />
          </View>
          <View style={styles.heroTextCol}>
            <Text style={styles.sessionCodeText}>{displayCode}</Text>
            {timeSuffix ? (
              <View style={styles.sessionBadgeRow}>
                <RecordTimeBadge suffix={timeSuffix} />
              </View>
            ) : null}
            <Text style={styles.sessionTypeText}>{session.type}</Text>
          </View>
          <View style={styles.completedBadge}>
            <Text style={styles.completedBadgeText}>
              {session.sessionStatus}
            </Text>
          </View>
        </View>
        <Text style={styles.heroDateRangeText}>{session.dateDisplay}</Text>
      </View>

      {/* Card 2: Performer & Warehouse & Start/End Times */}
      <View style={styles.sessionInfoCard}>
        <View style={styles.infoRow}>
          <AppIcon name="user" size={18} color={P08_SESSION_PAINTS.secondaryTextAndIcon} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoNameText}>{operatorName}</Text>
            <Text style={styles.infoSubText}>Người thực hiện</Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <AppIcon name="warehouse" size={18} color={P08_SESSION_PAINTS.secondaryTextAndIcon} />
          <Text style={styles.infoWarehouseText}>{warehouseName}</Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.timesRow}>
          <View style={styles.timeCol}>
            <AppIcon name="clock" size={16} color={P08_SESSION_PAINTS.secondaryTextAndIcon} />
            <View>
              <Text style={styles.timeValText}>{session.startTime}</Text>
              <Text style={styles.timeLabelText}>Bắt đầu</Text>
            </View>
          </View>
          <View style={styles.timeCol}>
            <AppIcon name="clock" size={16} color={P08_SESSION_PAINTS.secondaryTextAndIcon} />
            <View>
              <Text style={styles.timeValText}>{session.endTime}</Text>
              <Text style={styles.timeLabelText}>Kết thúc</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Card 3: 3 Stat Tiles in a row */}
      <View style={styles.statTilesRow}>
        <View style={styles.sessionStatTile}>
          <Text style={styles.statValText}>{session.total}</Text>
          <Text style={styles.statLabelText}>Tổng lượt quét</Text>
        </View>
        <View style={styles.sessionStatTile}>
          <Text style={styles.statValText}>{session.accepted}</Text>
          <Text style={styles.statLabelText}>Mã hợp lệ</Text>
        </View>
        <View style={[styles.sessionStatTile, styles.sessionStatWarningTile]}>
          <Text style={[styles.statValText, { color: P08_SESSION_PAINTS.warningText }]}>
            {session.duplicate}
          </Text>
          <Text style={[styles.statLabelText, { color: P08_SESSION_PAINTS.warningText, fontWeight: '600' }]}>
            Mã trùng
          </Text>
        </View>
      </View>

      {/* Section: Danh sách mã đã quét */}
      <View style={styles.scannedSection}>
        <View style={styles.scannedHeaderRow}>
          <Text style={styles.scannedSectionTitle}>Danh sách mã đã quét</Text>
          {session.events.length > 5 ? (
            <Pressable
              onPress={onToggleExpand}
              style={styles.expandToggle}
              accessibilityRole="button"
              accessibilityLabel={allCodesExpanded ? 'Thu gọn' : 'Xem tất cả'}
            >
              <Text style={styles.expandToggleText}>
                {allCodesExpanded ? 'Thu gọn' : 'Xem tất cả'}
              </Text>
              <P08ControlIcon
                name={allCodesExpanded ? 'down' : 'chevron'}
                color={P08_SESSION_PAINTS.secondaryTextAndIcon}
                size={14}
              />
            </Pressable>
          ) : null}
        </View>

        {scannedItems.map(item => {
          const isDup = item.status === 'DUPLICATE';
          const isErr = item.status === 'ERROR';
          return (
            <View key={item.index} style={styles.scannedCodeCard}>
              <View
                style={[
                  styles.scannedIndexBubble,
                  isDup && styles.scannedIndexWarning,
                ]}
              >
                <Text
                  style={[
                    styles.scannedIndexText,
                    isDup && { color: P08_SESSION_PAINTS.warningText },
                  ]}
                >
                  {item.index}
                </Text>
              </View>

              <View style={styles.scannedContentCol}>
                <View style={styles.codeRowTop}>
                  <Text style={styles.codeText}>{item.code}</Text>
                  <Text style={styles.codeTimeText}>{item.time}</Text>
                </View>
                <View style={styles.codeRowBottom}>
                  <Text style={styles.codeSubText} numberOfLines={1}>
                    {item.subtitle}
                  </Text>
                  <View
                    style={[
                      styles.scannedStatusBadge,
                      isDup
                        ? styles.statusBadgeWarning
                        : isErr
                        ? styles.statusBadgeError
                        : styles.statusBadgeSuccess,
                    ]}
                  >
                    <Text
                      style={[
                        styles.scannedStatusText,
                        isDup
                          ? { color: P08_SESSION_PAINTS.warningText }
                          : isErr
                          ? { color: P08_SESSION_PAINTS.errorText }
                          : { color: P08_SESSION_PAINTS.successText },
                      ]}
                    >
                      {isDup ? 'Mã trùng' : isErr ? 'Lỗi' : 'Hợp lệ'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          );
        })}
      </View>

      {/* Bottom Info Banner */}
      <View style={styles.sessionNoticeBanner}>
        <AppIcon name="info" size={18} color={P08_SESSION_PAINTS.noticeIcon} />
        <Text style={styles.noticeText}>
          {formatDocumentDateCode(session.doc)} · Chờ xử lý trên Web. Kết quả chứng từ tách biệt trạng
          thái phiên.
        </Text>
      </View>

      {/* Bottom CTA Button */}
      <Button
        label="Danh sách phiên quét →"
        variant="secondary"
        style={styles.sessionListButton}
        labelStyle={styles.sessionListButtonText}
        onPress={onOpenSessionList}
      />


    </View>
  );
}

export function P08SessionListView({
  sessions = P08_SESSIONS,
  category = 'ALL',
  onCategoryChange,
  searchQuery = '',
  onSearchChange,
  onSelectSession,
  onOpenSort,
}: {
  sessions?: P08SessionItem[];
  category?: 'ALL' | 'INBOUND' | 'OUTBOUND' | 'SCAN';
  onCategoryChange(cat: 'ALL' | 'INBOUND' | 'OUTBOUND' | 'SCAN'): void;
  searchQuery?: string;
  onSearchChange(q: string): void;
  onSelectSession(id: string): void;
  onOpenSort?(): void;
}) {
  const filtered = sessions.filter(s => {
    const matchCategory =
      category === 'ALL' ||
      (category === 'INBOUND' && s.category === 'INBOUND') ||
      (category === 'OUTBOUND' && s.category === 'OUTBOUND') ||
      (category === 'SCAN' && s.category === 'SCAN');
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      s.id.toLowerCase().includes(q) ||
      s.doc.toLowerCase().includes(q) ||
      s.actor.toLowerCase().includes(q) ||
      s.type.toLowerCase().includes(q) ||
      s.countText.toLowerCase().includes(q);
    return matchCategory && matchQuery;
  });

  return (
    <View style={styles.listContainer}>
      {/* Search and Filter Row */}
      <View style={styles.searchRow}>
        <View style={styles.searchInputBox}>
          <AppIcon name="search" size={18} color={P08_SESSION_PAINTS.placeholderTextAndIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm phiên, chứng từ hoặc người thao tác"
            placeholderTextColor={P08_SESSION_PAINTS.placeholderTextAndIcon}
            value={searchQuery}
            onChangeText={onSearchChange}
          />
        </View>
        <Pressable
          style={styles.filterBtn}
          accessibilityLabel="Bộ lọc"
        >
          <AppIcon name="filter" size={20} color={P08_SESSION_PAINTS.onActiveControl} />
        </Pressable>
      </View>

      {/* Category Pills Row */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryRow}
      >
        {[
          { key: 'ALL', label: 'Tất cả' },
          { key: 'INBOUND', label: 'Nhập kho' },
          { key: 'OUTBOUND', label: 'Xuất linh kiện' },
          { key: 'SCAN', label: 'Phiên quét mã' },
        ].map(cat => {
          const active = category === cat.key;
          return (
            <Pressable
              key={cat.key}
              onPress={() =>
                onCategoryChange(cat.key as 'ALL' | 'INBOUND' | 'OUTBOUND' | 'SCAN')
              }
              style={[
                styles.categoryChip,
                active ? styles.categoryChipActive : styles.categoryChipInactive,
              ]}
            >
              <Text
                style={[
                  styles.categoryChipText,
                  active ? styles.categoryChipTextActive : styles.categoryChipTextInactive,
                ]}
              >
                {cat.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Date Filter Bar */}
      <Pressable style={styles.dateBar}>
        <AppIcon name="calendar" size={16} color={P08_SESSION_PAINTS.listSecondaryTextAndIcon} />
        <Text style={styles.dateBarText}>Tất cả ngày</Text>
      </Pressable>

      {/* Results Count & Sort Meta */}
      <View style={styles.metaRow}>
        <View style={styles.countPill}>
          <Text style={styles.countPillText}>{filtered.length} kết quả</Text>
        </View>
        <Pressable
          onPress={onOpenSort}
          style={styles.sortToggle}
        >
          <Text style={styles.sortToggleText}>Thứ tự ban đầu</Text>
          <P08ControlIcon name="down" size={14} color={P08_SESSION_PAINTS.listSecondaryTextAndIcon} />
        </Pressable>
      </View>

      {/* Sessions List Cards */}
      {filtered.map(s => {
        const isGreen = s.statusTone === 'green';
        const displayCode = formatDocumentDateCode(s.id);
        const timeSuffix = extractDocumentTimeSuffix(s.id, s.startTime);
        return (
          <Pressable
            key={s.id}
            accessibilityRole="button"
            accessibilityLabel={`Mở phiên quét ${displayCode}`}
            onPress={() => onSelectSession(s.id)}
            style={styles.sessionRowCard}
          >
            <View style={styles.sessionCardTop}>
              <View style={styles.sessionRowIconBubble}>
                <AppIcon name="scan" size={20} color={P08_SESSION_PAINTS.sessionIcon} />
              </View>

              <View style={styles.sessionCardDetails}>
                <View style={styles.sessionCardLine1}>
                  <Text style={styles.sessionCardId}>{displayCode}</Text>
                  <Text style={styles.sessionCardDate}>{s.dateDisplay}</Text>
                </View>

                {timeSuffix ? (
                  <View style={styles.sessionBadgeRow}>
                    <RecordTimeBadge suffix={timeSuffix} />
                  </View>
                ) : null}

                <View style={styles.sessionCardLine2}>
                  <Text style={styles.sessionCardType}>{s.type}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View
                      style={[
                        styles.sessionBadge,
                        isGreen ? styles.sessionBadgeGreen : styles.sessionBadgeAmber,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sessionBadgeText,
                          isGreen ? styles.badgeTextGreen : styles.badgeTextAmber,
                        ]}
                      >
                        {s.statusBadge}
                      </Text>
                    </View>
                    <P08ControlIcon name="chevron" size={14} color={P08_SESSION_PAINTS.placeholderTextAndIcon} />
                  </View>
                </View>

                <View style={styles.sessionCardLine3}>
                  <Text style={styles.sessionCardCount} numberOfLines={1}>
                    {s.countText}
                  </Text>
                </View>
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  detailContainer: { gap: 14 },
  listContainer: { gap: 12 },

  // Detail Card 1
  sessionHeroCard: {
    backgroundColor: P08_SESSION_PAINTS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: P08_SESSION_PAINTS.borderAndDivider,
    gap: 8,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sessionPurpleIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: P08_SESSION_PAINTS.sessionIconSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextCol: {
    flex: 1,
    gap: 2,
  },
  sessionCodeText: {
    fontSize: 18,
    fontWeight: '700',
    color: P08_SESSION_PAINTS.primaryText,
  },
  sessionTypeText: {
    fontSize: 13,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
  },
  completedBadge: {
    backgroundColor: P08_SESSION_PAINTS.successSurface,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  completedBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: P08_SESSION_PAINTS.successText,
  },
  heroDateRangeText: {
    fontSize: 13,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
    marginTop: 2,
  },

  // Detail Card 2
  sessionInfoCard: {
    backgroundColor: P08_SESSION_PAINTS.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: P08_SESSION_PAINTS.borderAndDivider,
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  infoNameText: {
    fontSize: 15,
    fontWeight: '700',
    color: P08_SESSION_PAINTS.primaryText,
  },
  infoSubText: {
    fontSize: 12,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
  },
  infoWarehouseText: {
    fontSize: 14,
    fontWeight: '500',
    color: P08_SESSION_PAINTS.primaryText,
  },
  divider: {
    height: 1,
    backgroundColor: P08_SESSION_PAINTS.borderAndDivider,
    marginVertical: 2,
  },
  timesRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 2,
  },
  timeCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeValText: {
    fontSize: 13,
    fontWeight: '600',
    color: P08_SESSION_PAINTS.primaryText,
  },
  timeLabelText: {
    fontSize: 12,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
  },

  // Detail Card 3
  statTilesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sessionStatTile: {
    flex: 1,
    backgroundColor: P08_SESSION_PAINTS.statSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: P08_SESSION_PAINTS.borderAndDivider,
    paddingVertical: 14,
    alignItems: 'center',
  },
  sessionStatWarningTile: {
    backgroundColor: P08_SESSION_PAINTS.statWarningSurface,
    borderColor: P08_SESSION_PAINTS.statWarningBorder,
  },
  statValText: {
    fontSize: 24,
    fontWeight: '700',
    color: P08_SESSION_PAINTS.primaryText,
  },
  statLabelText: {
    fontSize: 12,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
    marginTop: 2,
  },

  // Scanned Section
  scannedSection: {
    marginTop: 4,
    gap: 10,
  },
  scannedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scannedSectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: P08_SESSION_PAINTS.primaryText,
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  expandToggleText: {
    fontSize: 13,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
  },
  scannedCodeCard: {
    backgroundColor: P08_SESSION_PAINTS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: P08_SESSION_PAINTS.borderAndDivider,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scannedIndexBubble: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: P08_SESSION_PAINTS.inactiveControlSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannedIndexWarning: {
    backgroundColor: P08_SESSION_PAINTS.warningSurface,
  },
  scannedIndexText: {
    fontSize: 13,
    fontWeight: '600',
    color: P08_SESSION_PAINTS.indexText,
  },
  scannedContentCol: {
    flex: 1,
    gap: 4,
  },
  codeRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeText: {
    fontSize: 15,
    fontWeight: '700',
    color: P08_SESSION_PAINTS.primaryText,
  },
  codeTimeText: {
    fontSize: 12,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
  },
  codeRowBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeSubText: {
    fontSize: 13,
    color: P08_SESSION_PAINTS.secondaryTextAndIcon,
    flex: 1,
    marginRight: 8,
  },
  scannedStatusBadge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusBadgeSuccess: {
    backgroundColor: P08_SESSION_PAINTS.successSurface,
  },
  statusBadgeWarning: {
    backgroundColor: P08_SESSION_PAINTS.warningSurface,
  },
  statusBadgeError: {
    backgroundColor: P08_SESSION_PAINTS.errorSurface,
  },
  scannedStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },

  // Notice & Button
  sessionNoticeBanner: {
    backgroundColor: P08_SESSION_PAINTS.noticeSurface,
    borderWidth: 1,
    borderColor: P08_SESSION_PAINTS.noticeBorder,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 18,
    color: P08_SESSION_PAINTS.noticeText,
    flex: 1,
  },
  sessionListButton: {
    borderRadius: 10,
    backgroundColor: P08_SESSION_PAINTS.surface,
    borderColor: P08_SESSION_PAINTS.borderAndDivider,
    borderWidth: 1,
    paddingVertical: 14,
  },
  sessionListButtonText: {
    color: P08_SESSION_PAINTS.sessionListLink,
    fontWeight: '700',
    fontSize: 15,
  },
  hiddenCompatContainer: {
    position: 'absolute',
    width: 0,
    height: 0,
    opacity: 0,
    overflow: 'hidden',
  },

  // List View Styles
  searchRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  searchInputBox: {
    flex: 1,
    height: 46,
    backgroundColor: P08_SESSION_PAINTS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: P08_SESSION_PAINTS.borderAndDivider,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: P08_SESSION_PAINTS.primaryText,
    height: '100%',
    padding: 0,
  },
  filterBtn: {
    width: 46,
    height: 46,
    backgroundColor: P08_SESSION_PAINTS.activeControlSurface,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryRow: {
    gap: 8,
  },
  categoryChip: {
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  categoryChipActive: {
    backgroundColor: P08_SESSION_PAINTS.activeControlSurface,
  },
  categoryChipInactive: {
    backgroundColor: P08_SESSION_PAINTS.inactiveControlSurface,
  },
  categoryChipText: {
    fontSize: 13,
  },
  categoryChipTextActive: {
    color: P08_SESSION_PAINTS.onActiveControl,
    fontWeight: '700',
  },
  categoryChipTextInactive: {
    color: P08_SESSION_PAINTS.controlLabel,
    fontWeight: '500',
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: P08_SESSION_PAINTS.inactiveControlSurface,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
  },
  dateBarText: {
    fontSize: 13,
    color: P08_SESSION_PAINTS.controlLabel,
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 2,
  },
  countPill: {
    backgroundColor: P08_SESSION_PAINTS.inactiveControlSurface,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: P08_SESSION_PAINTS.listSecondaryTextAndIcon,
  },
  sortToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sortToggleText: {
    fontSize: 13,
    color: P08_SESSION_PAINTS.listSecondaryTextAndIcon,
  },
  sessionRowCard: {
    backgroundColor: P08_SESSION_PAINTS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: P08_SESSION_PAINTS.borderAndDivider,
    padding: 14,
    gap: 4,
  },
  sessionCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  sessionRowIconBubble: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: P08_SESSION_PAINTS.sessionIconSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionCardDetails: {
    flex: 1,
    gap: 4,
  },
  sessionCardLine1: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sessionCardId: {
    fontSize: 16,
    fontWeight: '700',
    color: P08_SESSION_PAINTS.primaryText,
  },
  sessionCardDate: {
    fontSize: 12,
    color: P08_SESSION_PAINTS.listSecondaryTextAndIcon,
  },
  sessionBadgeRow: {
    alignSelf: 'flex-start',
    marginTop: 1,
    marginBottom: 1,
  },
  sessionCardLine2: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 1,
  },
  sessionCardType: {
    fontSize: 14,
    color: P08_SESSION_PAINTS.controlLabel,
    fontWeight: '500',
  },
  sessionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sessionBadgeGreen: {
    backgroundColor: P08_SESSION_PAINTS.successSurface,
  },
  sessionBadgeAmber: {
    backgroundColor: P08_SESSION_PAINTS.warningSurface,
  },
  sessionBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  badgeTextGreen: {
    color: P08_SESSION_PAINTS.successText,
  },
  badgeTextAmber: {
    color: P08_SESSION_PAINTS.warningText,
  },
  sessionCardLine3: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  sessionCardCount: {
    fontSize: 13,
    color: P08_SESSION_PAINTS.listSecondaryTextAndIcon,
    flex: 1,
    marginRight: 6,
  },
});
