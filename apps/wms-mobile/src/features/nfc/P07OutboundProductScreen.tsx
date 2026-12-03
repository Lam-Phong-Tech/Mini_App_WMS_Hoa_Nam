import { P07_OUTBOUND_PRODUCT_PAINTS } from '../../theme/reference/presenterPaints';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScannerTextInput as TextInput } from '../../ui/ScannerTextInput';
import { Text } from '../../ui/Text';
import { HN_UI } from '../../theme/uiKitV3';
import { HN_OPERATIONS } from '../../ui/hnHomeTokens';
import { apiClient } from '../../api/client';
import { captureSessionScope } from '../../auth/session';
import { getCurrentEnvironment } from '../../config/env';
import { messageForUser, toAppError } from '../../errors/AppError';
import { useProductPhotos } from '../documents/p12/useProductPhotos';
import { P04Icon } from '../inbound/P04Icon';
import type { NfcItem } from '../../services/wms/p07Catalog';

export interface P07OutboundProductScreenProps {
  onSelectProduct: (product: NfcItem) => void;
  onBack: () => void;
  selectionBanner?: string;
}

interface OutboundProductItem {
  id: string;
  serial_number: string;
  item_code?: string;
  status: string; // 'IN_STOCK' | 'PICKED' | 'PACKED' | 'ISSUED' | 'RESERVED' | etc.
  sku_id: string;
  sku_code: string;
  sku_name: string;
  unit: string;
  warehouse_id?: string;
  warehouse_name?: string;
  nfc_status?: 'ASSIGNED' | 'UNASSIGNED';
  nfc_code?: string;
  image_url?: string;
}

const STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING_OUTBOUND', label: 'Chờ xuất kho' },
  { key: 'OUTBOUNDED', label: 'Đã xuất kho' },
  { key: 'PENDING_APPROVAL', label: 'Chờ duyệt' },
] as const;

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveItemImageUrl(
  row: Record<string, unknown>,
  apiBaseUrl: string,
): string | undefined {
  const sku = (row.sku ?? {}) as Record<string, unknown>;
  const product = (row.product ?? {}) as Record<string, unknown>;

  const checkVal = (v: unknown): string | undefined => {
    if (typeof v === 'string' && v.trim()) {
      const trimmed = v.trim();
      if (/^https?:\/\//i.test(trimmed)) return trimmed;
      if (trimmed.startsWith('//')) return `https:${trimmed}`;
      if (trimmed.startsWith('/')) return `${apiBaseUrl}${trimmed}`;
      return `${apiBaseUrl}/${trimmed}`;
    }
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      const obj = v as Record<string, unknown>;
      return (
        checkVal(obj.full_url) ||
        checkVal(obj.url) ||
        checkVal(obj.path) ||
        checkVal(obj.file_path) ||
        checkVal(obj.src) ||
        checkVal(obj.thumbnail)
      );
    }
    if (Array.isArray(v) && v.length > 0) {
      for (const item of v) {
        const found = checkVal(item);
        if (found) return found;
      }
    }
    return undefined;
  };

  const direct =
    checkVal(row.image_url) ||
    checkVal(row.image) ||
    checkVal(row.thumbnail_url) ||
    checkVal(row.thumbnail) ||
    checkVal(row.photo_url) ||
    checkVal(row.photo) ||
    checkVal(row.avatar) ||
    checkVal(row.primary_image) ||
    checkVal(row.images) ||
    checkVal(row.photos) ||
    checkVal(row.gallery) ||
    checkVal(sku.image_url) ||
    checkVal(sku.image) ||
    checkVal(sku.primary_image_url) ||
    checkVal(sku.primary_image) ||
    checkVal(sku.thumbnail_url) ||
    checkVal(sku.thumbnail) ||
    checkVal(sku.photo_url) ||
    checkVal(sku.photo) ||
    checkVal(sku.picture) ||
    checkVal(sku.images) ||
    checkVal(sku.photos) ||
    checkVal(sku.gallery) ||
    checkVal(product.image_url) ||
    checkVal(product.image) ||
    checkVal(product.primary_image_url) ||
    checkVal(product.primary_image) ||
    checkVal(product.thumbnail_url) ||
    checkVal(product.thumbnail) ||
    checkVal(product.photo_url) ||
    checkVal(product.photo) ||
    checkVal(product.images) ||
    checkVal(product.photos);

  return direct;
}

function ProductThumbnail({ uri }: { uri?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [uri]);

  return (
    <View style={styles.thumbWrap}>
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={styles.thumbImage}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={styles.thumbPlaceholder}>
          <P04Icon name="box" size={24} color={HN_UI.textMuted} />
          <Text style={styles.thumbPlaceholderText}>Chưa có ảnh</Text>
        </View>
      )}
    </View>
  );
}

export function P07OutboundProductScreen(props: P07OutboundProductScreenProps) {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<typeof STATUS_TABS[number]['key']>('ALL');
  const [items, setItems] = useState<OutboundProductItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const listRead = useRef(0);

  const scope = captureSessionScope();
  const warehouseId = scope.warehouseId;

  const skuIds = useMemo(
    () => items.map(item => item.sku_id).filter(id => Boolean(id) && id.length > 5),
    [items],
  );
  const skuPhotos = useProductPhotos(
    skuIds,
    warehouseId ?? 'p07-outbound-product',
    skuIds.length > 0,
  );

  const loadData = useCallback(async (searchQuery: string, tab: string) => {
    const read = ++listRead.current;
    setLoading(true);
    setItems([]);
    setError(undefined);
    try {
      let itemStatus = 'ALL';
      if (tab === 'PENDING_OUTBOUND') itemStatus = 'IN_STOCK';
      else if (tab === 'OUTBOUNDED') itemStatus = 'ISSUED';
      else if (tab === 'PENDING_APPROVAL') itemStatus = 'RESERVED';

      const response = await apiClient.get<{
        success: boolean;
        data?: Array<Record<string, unknown>>;
        items?: Array<Record<string, unknown>>;
      }>('/api/v1/mini-app/items', {
        query: {
          warehouse_id: warehouseId ?? undefined,
          keyword: searchQuery.trim() || undefined,
          item_status: itemStatus,
          nfc_status: 'ALL',
          per_page: 50,
        },
      });

      if (read !== listRead.current) return;
      const apiBaseUrl = getCurrentEnvironment().apiBaseUrl;
      const payload = response.data;
      if (payload?.success !== true) {
        throw new Error('Máy chủ chưa xác nhận tải danh sách thành công. Vui lòng thử lại.');
      }
      const rawList = payload.data !== undefined ? payload.data : payload.items;
      if (!Array.isArray(rawList)) {
        throw new Error('Dữ liệu danh sách sản phẩm không hợp lệ. Vui lòng thử lại.');
      }

      const parsed: OutboundProductItem[] = rawList
        .filter(
          (row) => row !== null && typeof row === 'object' && !Array.isArray(row),
        )
        .map<OutboundProductItem>((row) => {
          const sku = (row.sku ?? {}) as Record<string, unknown>;
          const product = (row.product ?? {}) as Record<string, unknown>;
          return {
            id: readString(row.id ?? row.item_id ?? ''),
            serial_number: readString(
              row.serial_number ?? row.raw_code ?? row.code ?? '',
            ),
            item_code: row.item_code ? String(row.item_code) : undefined,
            status: readString(row.status ?? row.item_status),
            sku_id: readString(
              row.sku_id ??
                sku.sku_id ??
                sku.id ??
                product.sku_id ??
                product.id ??
                '',
            ),
            sku_code: readString(
              row.sku_code ??
                sku.sku_code ??
                sku.code ??
                product.sku_code ??
                product.code ??
                '',
            ),
            sku_name: readString(
              row.sku_name ??
                sku.sku_name ??
                sku.name ??
                product.product_name ??
                product.name ??
                '',
            ),
            unit: String(row.unit ?? sku.unit ?? product.unit ?? 'Cái'),
            warehouse_id: row.warehouse_id ? String(row.warehouse_id) : undefined,
            warehouse_name: String(
              row.warehouse_name ?? row.warehouse_name_snapshot ?? 'Kho Tổng',
            ),
            nfc_status: row.nfc_status === 'ASSIGNED' ? 'ASSIGNED' : 'UNASSIGNED',
            nfc_code: row.nfc_code ? String(row.nfc_code) : undefined,
            image_url: resolveItemImageUrl(row, apiBaseUrl),
          };
        })
        .filter(
          (item) =>
            item.id &&
            item.serial_number &&
            item.sku_id &&
            item.sku_code &&
            item.sku_name &&
            [
              'IN_STOCK',
              'PICKED',
              'PACKED',
              'ISSUED',
              'DISPATCHED',
              'IN_WARRANTY',
              'RESERVED',
              'PENDING_APPROVAL',
              'CANCELLED',
            ].includes(item.status),
        );
      if (parsed.length !== rawList.length) {
        throw new Error('Dữ liệu sản phẩm chưa đầy đủ hoặc không hợp lệ. Vui lòng tải lại danh sách.');
      }
      setItems(parsed);
    } catch (failure) {
      if (read !== listRead.current) return;
      setItems([]);
      setError(messageForUser(toAppError(failure)));
    } finally {
      if (read === listRead.current) setLoading(false);
    }
  }, [warehouseId]);

  useEffect(() => {
    void loadData(query, activeTab);
    return () => { listRead.current += 1; };
  }, [loadData, activeTab, query]);

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      // Tab filter
      if (activeTab === 'PENDING_OUTBOUND') {
        if (!['IN_STOCK', 'PICKED', 'PACKED'].includes(item.status)) return false;
      } else if (activeTab === 'OUTBOUNDED') {
        if (!['ISSUED', 'DISPATCHED'].includes(item.status)) return false;
      } else if (activeTab === 'PENDING_APPROVAL') {
        if (!['RESERVED', 'PENDING_APPROVAL'].includes(item.status)) return false;
      }

      // Query filter
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const matchSn = item.serial_number.toLowerCase().includes(q);
        const matchName = item.sku_name.toLowerCase().includes(q);
        const matchSku = item.sku_code.toLowerCase().includes(q);
        return matchSn || matchName || matchSku;
      }
      return true;
    });
  }, [items, activeTab, query]);

  const handleSelect = (item: OutboundProductItem) => {
    const nfcItem: NfcItem = {
      item_id: item.id,
      serial_number: item.serial_number,
      item_status: item.status,
      nfc_status: item.nfc_status ?? 'UNASSIGNED',
      sku: {
        sku_id: item.sku_id,
        sku_code: item.sku_code,
        sku_name: item.sku_name,
        unit: item.unit,
      },
    };
    props.onSelectProduct(nfcItem);
  };

  const renderStatusBadge = (status: string) => {
    let label = 'Chờ xuất kho';
    let bg = P07_OUTBOUND_PRODUCT_PAINTS.waitingSurface;
    let text = P07_OUTBOUND_PRODUCT_PAINTS.waitingText;

    if (['ISSUED', 'DISPATCHED'].includes(status)) {
      label = 'Đã xuất kho';
      bg = P07_OUTBOUND_PRODUCT_PAINTS.issuedSurface;
      text = P07_OUTBOUND_PRODUCT_PAINTS.issuedText;
    } else if (status === 'IN_WARRANTY') {
      label = 'Đang bảo hành';
      bg = HN_OPERATIONS.warranty.soft;
      text = HN_OPERATIONS.warranty.ink;
    } else if (['RESERVED', 'PENDING_APPROVAL'].includes(status)) {
      label = 'Chờ duyệt';
      bg = P07_OUTBOUND_PRODUCT_PAINTS.approvalSurface;
      text = P07_OUTBOUND_PRODUCT_PAINTS.approvalText;
    } else if (['CANCELLED'].includes(status)) {
      label = 'Đã huỷ';
      bg = P07_OUTBOUND_PRODUCT_PAINTS.cancelledSurface;
      text = P07_OUTBOUND_PRODUCT_PAINTS.cancelledText;
    }

    return (
      <View style={[styles.badge, { backgroundColor: bg }]}>
        <Text style={[styles.badgeText, { color: text }]}>{label}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header - Brand Teal matching 'Tra cứu sản phẩm' */}
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeAreaHeader}>
        <StatusBar barStyle="light-content" />
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            onPress={props.onBack}
            style={styles.backBtn}
          >
            <P04Icon name="arrow-left" size={26} color={P07_OUTBOUND_PRODUCT_PAINTS.headerIcon} />
          </Pressable>
          <View style={styles.headerTitles}>
            <Text style={styles.headerTitle}>Chọn sản phẩm liên kết NFC</Text>
            <Text style={styles.headerSubtitle}>Chọn sản phẩm để liên kết thẻ NFC</Text>
          </View>
        </View>
      </SafeAreaView>

      {/* Sheet Body - Rounded sheet matching 'Tra cứu sản phẩm' */}
      <View style={styles.bodySheet}>
        {/* Selection Banner */}
        {props.selectionBanner ? (
          <View style={styles.banner}>
            <Text style={styles.bannerIcon}>ℹ️</Text>
            <Text style={styles.bannerText}>{props.selectionBanner}</Text>
          </View>
        ) : null}

        {/* Search Input Bar */}
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>🔍</Text>
            <TextInput
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Nhập mã, tên sản phẩm, SKU, serial..."
              placeholderTextColor={HN_UI.textMuted}
              returnKeyType="search"
              onSubmitEditing={() => void loadData(query, activeTab)}
            />
            {query.trim().length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xóa tìm kiếm"
                onPress={() => {
                  setQuery('');
                  void loadData('', activeTab);
                }}
                style={styles.clearBtn}
              >
                <Text style={styles.clearText}>×</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Status Tabs - Pill Capsule style matching 'Tra cứu sản phẩm' */}
        <View style={styles.tabBarWrapper}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabScroll}
          >
            {STATUS_TABS.map(tab => {
              const selected = activeTab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setActiveTab(tab.key)}
                  style={[styles.tabPill, selected && styles.tabPillSelected]}
                >
                  <Text style={[styles.tabPillLabel, selected && styles.tabPillLabelSelected]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Content List */}
        <ScrollView contentContainerStyle={styles.listContent}>
          {loading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={HN_UI.primary} />
              <Text style={styles.loadingText}>Đang tải danh sách sản phẩm xuất kho…</Text>
            </View>
          ) : error ? (
            <View style={styles.emptyWrap} accessibilityRole="alert">
              <Text style={styles.emptyTitle}>Không tải được danh sách sản phẩm</Text>
              <Text style={[styles.emptySubtitle, { color: HN_UI.danger }]}>{error}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Thử lại"
                onPress={() => void loadData(query, activeTab)}
                style={[styles.tabPill, { marginTop: 16, minHeight: 44 }]}
              >
                <Text style={styles.tabPillLabel}>Thử lại</Text>
              </Pressable>
            </View>
          ) : filteredItems.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>Không tìm thấy sản phẩm nào</Text>
              <Text style={styles.emptySubtitle}>
                Thử tìm với từ khóa khác hoặc chuyển tab trạng thái.
              </Text>
            </View>
          ) : (
            filteredItems.map(item => {
              const imageUri =
                item.image_url ||
                (item.sku_id ? skuPhotos[item.sku_id] : undefined) ||
                (item.sku_code
                  ? `https://images.bigk.click/Handtool/${item.sku_code}.jpg?v=r2-20260906`
                  : undefined);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Chọn ${item.sku_name}, ${item.serial_number}`}
                  onPress={() => handleSelect(item)}
                  style={styles.card}
                >
                  {/* Product Thumbnail */}
                  <ProductThumbnail uri={imageUri} />

                  {/* Card Details */}
                  <View style={styles.cardBody}>
                    {/* Header Row: Serial + Status Badge */}
                    <View style={styles.cardHeaderRow}>
                      <Text style={styles.cardCode}>
                        {item.serial_number}
                      </Text>
                      {renderStatusBadge(item.status)}
                    </View>

                    {/* Product Name */}
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cardName}>
                      {item.sku_name}
                    </Text>

                    {/* SKU & Unit */}
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.cardMeta}>
                      SKU: {item.sku_code} · {item.unit}
                    </Text>

                    {/* Warehouse Name & NFC Tag indicator */}
                    <View style={styles.cardFooterRow}>
                      <Text numberOfLines={1} ellipsizeMode="tail" style={styles.warehouseText}>
                        Kho: {item.warehouse_name ?? 'Kho Tổng'}
                      </Text>
                      <View
                        style={[
                          styles.nfcBadge,
                          {
                            backgroundColor:
                              item.nfc_status === 'ASSIGNED'
                                ? HN_OPERATIONS.nfc.soft
                                : P07_OUTBOUND_PRODUCT_PAINTS.loadMoreSurface,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.nfcBadgeText,
                            {
                              color:
                                item.nfc_status === 'ASSIGNED'
                                  ? HN_OPERATIONS.nfc.ink
                                  : HN_UI.textMuted,
                            },
                          ]}
                        >
                          {item.nfc_status === 'ASSIGNED' ? 'Đã có NFC' : 'Chưa có NFC'}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <Text style={styles.chevron}>›</Text>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: HN_UI.shell,
  },
  safeAreaHeader: {
    backgroundColor: HN_UI.shell,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 18,
    backgroundColor: HN_UI.shell,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    marginRight: 6,
  },
  headerTitles: {
    flex: 1,
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: P07_OUTBOUND_PRODUCT_PAINTS.headerTitle,
    lineHeight: 25,
  },
  headerSubtitle: {
    fontSize: 13,
    color: P07_OUTBOUND_PRODUCT_PAINTS.headerSubtitle,
    marginTop: 2,
  },
  bodySheet: {
    flex: 1,
    backgroundColor: P07_OUTBOUND_PRODUCT_PAINTS.bodyAndThumbnailSurface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: P07_OUTBOUND_PRODUCT_PAINTS.bannerSurface,
    borderWidth: 1,
    borderColor: P07_OUTBOUND_PRODUCT_PAINTS.bannerBorder,
    borderRadius: 12,
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  bannerIcon: {
    fontSize: 14,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    color: P07_OUTBOUND_PRODUCT_PAINTS.bannerText,
    lineHeight: 18,
    fontWeight: '500',
  },
  searchRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: P07_OUTBOUND_PRODUCT_PAINTS.cardAndControlSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: P07_OUTBOUND_PRODUCT_PAINTS.border,
    paddingHorizontal: 12,
    height: 44,
  },
  searchIcon: {
    fontSize: 15,
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: HN_UI.textPrimary,
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 6,
  },
  clearText: {
    fontSize: 18,
    color: HN_UI.textMuted,
    lineHeight: 18,
  },
  tabBarWrapper: {
    paddingVertical: 4,
  },
  tabScroll: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    gap: 8,
  },
  tabPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: P07_OUTBOUND_PRODUCT_PAINTS.cardAndControlSurface,
    borderWidth: 1,
    borderColor: P07_OUTBOUND_PRODUCT_PAINTS.border,
  },
  tabPillSelected: {
    backgroundColor: HN_UI.shell,
    borderColor: HN_UI.shell,
  },
  tabPillLabel: {
    fontSize: 13,
    color: P07_OUTBOUND_PRODUCT_PAINTS.inactiveTabText,
    fontWeight: '500',
  },
  tabPillLabelSelected: {
    color: P07_OUTBOUND_PRODUCT_PAINTS.selectedTabText,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 10,
  },
  loadingWrap: {
    padding: 48,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: HN_UI.textMuted,
  },
  emptyWrap: {
    padding: 48,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: HN_UI.textPrimary,
  },
  emptySubtitle: {
    fontSize: 13,
    color: HN_UI.textMuted,
    marginTop: 6,
    textAlign: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: P07_OUTBOUND_PRODUCT_PAINTS.cardAndControlSurface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: P07_OUTBOUND_PRODUCT_PAINTS.border,
    shadowColor: P07_OUTBOUND_PRODUCT_PAINTS.cardShadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  thumbWrap: {
    width: 68,
    height: 68,
    borderRadius: 12,
    backgroundColor: P07_OUTBOUND_PRODUCT_PAINTS.bodyAndThumbnailSurface,
    borderWidth: 1,
    borderColor: P07_OUTBOUND_PRODUCT_PAINTS.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    marginRight: 12,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: P07_OUTBOUND_PRODUCT_PAINTS.bodyAndThumbnailSurface,
    borderRadius: 8,
  },
  thumbPlaceholderText: {
    fontSize: 9,
    color: P07_OUTBOUND_PRODUCT_PAINTS.placeholderTextAndChevron,
    marginTop: 2,
    textAlign: 'center',
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    minWidth: 0,
  },
  cardCode: {
    fontSize: 15,
    fontWeight: '700',
    color: HN_UI.textPrimary,
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    flexShrink: 0,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardName: {
    fontSize: 14,
    fontWeight: '500',
    color: HN_UI.textPrimary,
  },
  cardMeta: {
    fontSize: 13,
    color: HN_UI.textMuted,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: 8,
  },
  warehouseText: {
    fontSize: 12,
    color: HN_UI.textMuted,
    flex: 1,
  },
  nfcBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  nfcBadgeText: {
    fontSize: 11,
    fontWeight: '500',
  },
  chevron: {
    fontSize: 22,
    color: P07_OUTBOUND_PRODUCT_PAINTS.placeholderTextAndChevron,
    marginLeft: 8,
  },
});
