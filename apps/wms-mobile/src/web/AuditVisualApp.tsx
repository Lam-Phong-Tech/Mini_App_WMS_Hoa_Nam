import React, { useState, useMemo, useEffect } from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '../theme/ThemeProvider';
import { BottomNav, type BottomNavItem, type BottomNavKey } from '../ui/BottomNav';

const IMPLEMENTED_TABS: readonly BottomNavItem[] = [
  { key: 'home', label: 'Trang chủ', icon: 'home' },
  { key: 'documents', label: 'Chứng từ', icon: 'approvals' },
  { key: 'scan', label: 'Quét mã', icon: 'scan' },
  { key: 'history', label: 'Lịch sử', icon: 'history' },
  { key: 'profile', label: 'Cá nhân', icon: 'profile' },
];
import { HomeScreen } from '../features/home/HomeScreen';
import { P08HistoryScreen } from '../features/history/P08HistoryScreen';
import { createP08Fixture, type P08PanelId } from './P08ReviewFixtures';
import { ProfileScreen } from '../features/profile/ProfileScreen';
import { P03Surface } from '../features/scan/P03Dialog';
import { P12Screen } from '../features/documents/p12/P12Screen';
import { setSession } from '../auth/session';
import { createP12Service } from '../features/documents/p12/service';
import { createP12Controller } from '../features/documents/p12/controller';
import * as m from '../../__tests__/fixtures/p12Protocol';
import { makeR10Transport } from './p12ReviewData';

export type AuditScreenKey =
  | 'home'
  | 'documents'
  | 'doc_detail'
  | 'scan'
  | 'history_hub'
  | 'history_list'
  | 'history_detail'
  | 'history_session'
  | 'profile';

const SCREENS: { key: AuditScreenKey; label: string; tab: BottomNavKey }[] = [
  { key: 'home', label: '1. Trang chủ', tab: 'home' },
  { key: 'documents', label: '2. Chứng từ (DS)', tab: 'documents' },
  { key: 'doc_detail', label: '3. Chứng từ (CT)', tab: 'documents' },
  { key: 'scan', label: '4. Quét mã', tab: 'scan' },
  { key: 'history_hub', label: '5. Lịch sử Hub', tab: 'history' },
  { key: 'history_list', label: '6. Lịch sử chung', tab: 'history' },
  { key: 'history_detail', label: '7. Chi tiết lịch sử', tab: 'history' },
  { key: 'history_session', label: '8. Xem phiên quét', tab: 'history' },
  { key: 'profile', label: '9. Cá nhân', tab: 'profile' },
];

export function AuditVisualApp() {
  const urlParams = new URLSearchParams(window.location.search);
  const initialScreen = (urlParams.get('screen') as AuditScreenKey) || 'home';
  const [activeScreen, setActiveScreen] = useState<AuditScreenKey>(initialScreen);

  const currentTab = useMemo(() => {
    return SCREENS.find(s => s.key === activeScreen)?.tab || 'home';
  }, [activeScreen]);

  // Fixtures for P08
  const p08ListFixture = useMemo(() => createP08Fixture('P08.S01'), []);
  const p08DetailFixture = useMemo(() => createP08Fixture('P08.S02'), []);
  const p08SessionFixture = useMemo(() => createP08Fixture('P08.S03'), []);
  const p08HubFixture = useMemo(() => createP08Fixture('P08.S04'), []);

  // Fixtures for P12
  const [p12LoadedState, setP12LoadedState] = useState<{ service: any; user: any; retained: { current: any } } | undefined>();

  useEffect(() => {
    setSession({
      accessToken: 'LOCAL_ONLY_NOT_A_CREDENTIAL',
      userId: m.actor,
      authSessionId: m.session,
      activeWarehouseId: m.warehouse,
    });
    const transport = makeR10Transport('ready');
    const user = {
      id: m.actor,
      auth_session_id: m.session,
      active_warehouse_id: m.warehouse,
      warehouse_context: { status: 'READY' as const },
      available_warehouses: [{ warehouse_id: m.warehouse, status: 'ACTIVE', name: 'Kho tổng Hoa Nam' }],
      permissions: m.context().rights,
    };
    const client = {
      async get(path: string, options: any = {}) {
        const r = await transport(path, options.query ?? {}, options.signal);
        const data = await r.json();
        return { status: r.status, data, header: (k: string) => r.headers.get(k) };
      },
    };
    const service = createP12Service(() => ({ user }), { client, origin: 'https://p12.invalid' });
    const c = createP12Controller(service);
    (async () => {
      await c.load();
      const target = transport.seed[0];
      if (activeScreen === 'doc_detail') {
        await c.open(target.type, target.id);
      }
      setP12LoadedState({ service, user, retained: { current: c.snapshot() } });
    })();
  }, [activeScreen]);

  return (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } }}>
      <ThemeProvider>
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100%', maxWidth: 494, margin: '0 auto', background: '#F8FAFC' }}>
          {/* Audit Navigation Bar at Top */}
          <div
            id="audit-nav"
            style={{
              padding: '6px 8px',
              background: '#0F172A',
              color: '#FFFFFF',
              display: 'flex',
              gap: 6,
              overflowX: 'auto',
              whiteSpace: 'nowrap',
              fontSize: 12,
              zIndex: 99999,
              flexShrink: 0,
            }}
          >
            {SCREENS.map(s => (
              <button
                key={s.key}
                id={`audit-btn-${s.key}`}
                onClick={() => setActiveScreen(s.key)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: 'none',
                  background: activeScreen === s.key ? '#0284C7' : '#334155',
                  color: '#FFFFFF',
                  fontWeight: activeScreen === s.key ? 'bold' : 'normal',
                  cursor: 'pointer',
                }}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Active Screen Body */}
          <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column' }}>
            {activeScreen === 'home' && (
              <HomeScreen
                userName="supperadmin"
                confirmedShift={{
                  id: '08000000-0000-4000-8000-000000000004',
                  status: 'ACTIVE',
                  started_at: '2026-11-16T08:00:00Z',
                  warehouse_id: '08000000-0000-4000-8000-000000000003',
                  user_id: '08000000-0000-4000-8000-000000000001',
                  user_name: 'supperadmin',
                  preview_ready: true,
                }}
                deps={{
                  fetchSummary: async () => ({
                    kpi: { inProgress: 8, completedToday: 32, pendingReview: 2 },
                    recentDocuments: [
                      { id: '1', doc_number: 'PX-20261116-01', kind: 'outbound', status: 'PROCESSING', updated_at: '2026-11-16T09:00:00Z', created_at: '2026-11-16T08:30:00Z' },
                      { id: '2', doc_number: 'NK-20261116-02', kind: 'inbound', status: 'COMPLETED', updated_at: '2026-11-16T08:45:00Z', created_at: '2026-11-16T08:15:00Z' },
                    ],
                  }),
                }}
              />
            )}

            {activeScreen === 'documents' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                {p12LoadedState ? (
                  <P12Screen
                    key="p12-documents-loaded"
                    service={p12LoadedState.service}
                    user={p12LoadedState.user}
                    retained={p12LoadedState.retained}
                    onBack={() => setActiveScreen('home')}
                    onOwnerIntent={() => {}}
                  />
                ) : null}
              </View>
            )}

            {activeScreen === 'doc_detail' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                {p12LoadedState ? (
                  <P12Screen
                    key="p12-detail-loaded"
                    service={p12LoadedState.service}
                    user={p12LoadedState.user}
                    retained={p12LoadedState.retained}
                    onBack={() => setActiveScreen('documents')}
                    onOwnerIntent={() => {}}
                  />
                ) : null}
              </View>
            )}

            {activeScreen === 'scan' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                <P03Surface
                  panel="S01"
                  busy={false}
                  serverLinked={true}
                  onBack={() => setActiveScreen('home')}
                  onChoose={() => {}}
                  actions={[{ label: 'Về Trang chủ', kind: 'primary', onPress: () => setActiveScreen('home') }]}
                />
              </View>
            )}

            {activeScreen === 'history_hub' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                <P08HistoryScreen {...p08HubFixture} onSelectTab={t => setActiveScreen(t === 'history_list' ? 'history_list' : 'history_hub')} />
              </View>
            )}

            {activeScreen === 'history_list' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                <P08HistoryScreen
                  {...p08ListFixture}
                  onOpenDocument={() => setActiveScreen('history_detail')}
                  onSelectTab={t => setActiveScreen(t === 'hub' ? 'history_hub' : 'history_list')}
                />
              </View>
            )}

            {activeScreen === 'history_detail' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                <P08HistoryScreen
                  {...p08DetailFixture}
                  onBack={() => setActiveScreen('history_list')}
                  onOpenSession={() => setActiveScreen('history_session')}
                />
              </View>
            )}

            {activeScreen === 'history_session' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                <P08HistoryScreen
                  {...p08SessionFixture}
                  onBack={() => setActiveScreen('history_detail')}
                />
              </View>
            )}

            {activeScreen === 'profile' && (
              <View style={{ flex: 1, minHeight: 0 }}>
                <ProfileScreen
                  fetchUser={async () => ({
                    id: '08000000-0000-4000-8000-000000000001',
                    user_id: '08000000-0000-4000-8000-000000000001',
                    name: 'supperadmin',
                    phone: '0901234567',
                    email: 'supperadmin@hoanam.vn',
                    auth_session_id: '08000000-0000-4000-8000-000000000002',
                    active_warehouse_id: '08000000-0000-4000-8000-000000000003',
                    warehouse_context: { status: 'READY' },
                    available_warehouses: [{ warehouse_id: '08000000-0000-4000-8000-000000000003', name: 'Kho tổng Hoa Nam', status: 'ACTIVE' }],
                    permissions: ['all'],
                  })}
                  onBack={() => setActiveScreen('home')}
                />
              </View>
            )}
          </div>

          {/* Standard Bottom Navigation Bar */}
          <BottomNav
            items={IMPLEMENTED_TABS}
            activeKey={currentTab}
            onSelect={key => {
              if (key === 'home') setActiveScreen('home');
              else if (key === 'documents') setActiveScreen('documents');
              else if (key === 'scan') setActiveScreen('scan');
              else if (key === 'history') setActiveScreen('history_hub');
              else if (key === 'profile') setActiveScreen('profile');
            }}
          />
        </div>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
