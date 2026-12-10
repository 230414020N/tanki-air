import { useState } from 'react';
import { LayoutShell } from './components/LayoutShell.tsx';
import type { NavPageId } from './components/LayoutShell.tsx';
import { IoTProvider } from './context/IoTContext.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { DeviceControlPage } from './pages/DeviceControlPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage.tsx';
import { SensorAnalyticsPage } from './pages/SensorAnalyticsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { WaterTankPage } from './pages/WaterTankPage.tsx';

function AppRouter() {
  const [activePage, setActivePage] = useState<NavPageId>('dashboard');

  return (
    <LayoutShell activePage={activePage} onNavigate={setActivePage}>
      {activePage === 'dashboard' && <DashboardPage onNavigate={setActivePage} />}
      {activePage === 'monitoring' && <LiveMonitoringPage />}
      {activePage === 'tank' && <WaterTankPage />}
      {activePage === 'analytics' && <SensorAnalyticsPage />}
      {activePage === 'control' && <DeviceControlPage />}
      {activePage === 'history' && <HistoryPage />}
      {activePage === 'settings' && <SettingsPage />}
    </LayoutShell>
  );
}

export default function App() {
  return (
    <IoTProvider>
      <AppRouter />
    </IoTProvider>
  );
}
