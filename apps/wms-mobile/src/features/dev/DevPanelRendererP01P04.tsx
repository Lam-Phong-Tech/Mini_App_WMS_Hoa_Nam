import { DEV_PANEL_PAINTS } from '../../theme/reference/presenterPaints';
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScannerNativeText as Text } from '../../ui/ScannerNativeText';
import { HN_UI } from '../../theme/uiKitV3';
import { LoginScreen } from '../auth/LoginScreen';
import { SessionConfirmationScreen } from '../auth/SessionConfirmationScreen';
import { P03Surface } from '../scan/P03Dialog';
import { BottomNav } from '../../ui/BottomNav';
import { InboundCreateScreen } from '../inbound/InboundCreateScreen';
import { BusinessScanScreen } from '../scan/BusinessScanScreen';
import { InboundReviewScreen } from '../inbound/InboundReviewScreen';
import { InboundResultScreen } from '../inbound/InboundResultScreen';
import type { InboundDraft } from '../inbound/inboundDraft';
import type { CurrentUser } from '../../services/wms/types';
import type { WorkShift } from '../../services/wms/workShift';

export interface DevPanelRendererProps {
  panel: string;
}

const warehouseId = '01a06f33-6bff-70b8-a089-3c68a83b11a8';
const fixtureUser: CurrentUser = {
  id: 'usr-admin-02',
  auth_session_id: 'sess-02',
  name: 'Quản trị hệ thống 02',
  role: 'Quản trị hệ thống',
  active_warehouse_id: warehouseId,
  warehouse_context: { status: 'READY' },
  available_warehouses: [
    { warehouse_id: warehouseId, name: 'Kho tổng Hoa Nam', code: 'KTHN', status: 'ACTIVE' },
  ],
};

const readyShift: WorkShift = {
  shift_id: 'fixture-shift-01',
  actor_id: 'usr-admin-02',
  auth_session_id: 'sess-02',
  warehouse_id: warehouseId,
  status: 'ACTIVE',
  preview_ready: true,
  started_at: '2026-11-17T08:00:00+07:00',
};

const realInboundDraft: InboundDraft = {
  name: 'PN-20261117153000',
  localDocumentRef: 'PN-20261117153000',
  warehouseId: warehouseId,
  warehouseName: 'Kho tổng Hoa Nam',
  supplierId: '01a06f33-6bff-70b8-a089-3c68a83b9999',
  supplierName: 'Công ty TNHH Thiết Bị Điện DongCheng',
  supplierCode: 'NCC-DONGCHENG',
  inboundCategory: 'PRODUCT',
  note: 'Nhập kho theo lô QR DEV/TEST',
  createdAt: '2026-11-17T15:30:00+07:00',
  step: 0,
  codes: [
    {
      key: 'code-1',
      raw: 'HN1|SKU=CLMP-DON-S01|ITEM=CLMP-DON-S01-001|SER=CLMP-DON-S01-001',
      sku: 'CLMP-DON-S01',
      skuName: 'Kìm/ê-tô kẹp DongCheng E42 — 18HP',
      itemId: 'CLMP-DON-S01-001',
      item: 'CLMP-DON-S01-001',
      itemType: 'PRODUCT',
      quantity: 1,
      source: 'SCANNER',
      at: 1731835800000,
    },
  ],
};

export function DevPanelRendererP01P04({ panel }: DevPanelRendererProps): React.ReactElement {
  switch (panel) {
    case 'P01.S01':
      return (
        <LoginScreen
          onSuccess={() => {}}
          onForgotPassword={() => {}}
        />
      );

    case 'P01.S02':
      return (
        <SessionConfirmationScreen
          fetchUser={async () => fixtureUser}
          fetchShift={async () => readyShift}
          fetchWarehouses={async () => ({
            items: [
              { id: warehouseId, name: 'Kho tổng Hoa Nam', code: 'KTHN', status: 'ACTIVE' } as any,
            ],
            total: 1,
            page: 1,
            per_page: 20,
            last_page: 1,
          } as any)}
          contextEnabled
          onContinue={() => {}}
          onLoggedOut={() => {}}
        />
      );

    case 'P03.S01':
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: HN_UI.shell }} edges={['top']}>
          <P03Surface
            panel="S01"
            onChoose={() => {}}
            onBack={() => {}}
            footer={<BottomNav activeKey="scan" onSelect={() => {}} />}
          />
        </SafeAreaView>
      );

    case 'P03.S02':
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: HN_UI.shell }} edges={['top']}>
          <P03Surface
            panel="S02"
            actions={[
              { label: 'Tiếp tục phiếu', kind: 'primary', onPress: () => {} },
              { label: 'Lưu nháp và thoát', kind: 'neutral', onPress: () => {} },
              { label: 'Bỏ phiếu', kind: 'danger-outline', onPress: () => {} },
              { label: 'Hủy', kind: 'text', onPress: () => {} },
            ]}
            onChoose={() => {}}
            onBack={() => {}}
            footer={<BottomNav activeKey="scan" onSelect={() => {}} />}
          />
        </SafeAreaView>
      );

    case 'P03.S03':
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: HN_UI.shell }} edges={['top']}>
          <P03Surface
            panel="S03"
            actions={[
              { label: 'Về Trang chủ', kind: 'primary', onPress: () => {} },
            ]}
            onChoose={() => {}}
            onBack={() => {}}
            footer={<BottomNav activeKey="scan" onSelect={() => {}} />}
          />
        </SafeAreaView>
      );

    case 'P03.S04':
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: HN_UI.shell }} edges={['top']}>
          <P03Surface
            panel="S04"
            actions={[
              { label: 'Quay lại', kind: 'neutral', onPress: () => {} },
              { label: 'Bỏ phiếu', kind: 'danger', onPress: () => {} },
            ]}
            onChoose={() => {}}
            onBack={() => {}}
            footer={<BottomNav activeKey="scan" onSelect={() => {}} />}
          />
        </SafeAreaView>
      );

    case 'P04.S01':
      return (
        <InboundCreateScreen
          draft={{
            ...realInboundDraft,
            codes: [],
          }}
          warehouses={{
            phase: 'ready',
            warehouses: [
              { id: warehouseId, name: 'Kho tổng Hoa Nam', code: 'KTHN', status: 'ACTIVE' } as any,
            ],
            reload: () => {},
          }}
          documentRef="PN-20261117153000"
          typeLabel="Nhập sản phẩm"
          onChange={() => {}}
          onContinue={() => {}}
          onBack={() => {}}
        />
      );

    case 'P04.S02':
      return (
        <BusinessScanScreen
          p04Context={{
            warehouseName: 'Kho tổng Hoa Nam',
            supplierName: 'Công ty TNHH Thiết Bị Điện DongCheng',
            supplierCode: 'NCC-DONGCHENG',
            documentRef: 'PN-20261117153000',
            typeLabel: 'Nhập sản phẩm',
            codes: realInboundDraft.codes,
            attempts: [
              {
                raw: 'HN1|SKU=CLMP-DON-S01|ITEM=CLMP-DON-S01-001|SER=CLMP-DON-S01-001',
                at: 1731835800000,
                kind: 'valid',
              },
            ],
          }}
          title="Nhập kho"
          documentName="PN-20261117153000"
          stepLabel="Bước 2/3"
          layout="board"
          sessionLabel="Phiên quét nhập kho"
          scannedCount={1}
          onScan={() => {}}
          onDone={() => {}}
          onBack={() => {}}
        />
      );

    case 'P04.S03':
      return (
        <InboundReviewScreen
          draft={realInboundDraft}
          documentRef="PN-20261117153000"
          actorName="Quản trị hệ thống 02"
          actorRole="Quản trị hệ thống"
          canSend={true}
          onRecord={() => {}}
          onBackToScan={() => {}}
        />
      );

    case 'P04.S04':
      return (
        <InboundResultScreen
          documentRef="PN-20261117153000"
          documentName="PN-20261117153000"
          codeCount={1}
          outcome="posted"
          warehouseName="Kho tổng Hoa Nam"
          sentAt="2026-11-17T15:30:00+07:00"
          postedOnWeb={false}
          onHome={() => {}}
          onNext={() => {}}
        />
      );

    default:
      return (
        <View style={styles.fallback}>
          <Text style={styles.fallbackText}>Panel {panel} chưa cấu hình</Text>
        </View>
      );
  }
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: HN_UI.shell,
  },
  fallbackText: {
    color: DEV_PANEL_PAINTS.fallbackText,
    fontSize: 18,
    fontWeight: 'bold',
  },
});
