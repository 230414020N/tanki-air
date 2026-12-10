import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Container,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Sliders,
  X,
} from 'lucide-react';
import { useIoT } from '../context/IoTContext.tsx';

export type NavPageId =
  | 'dashboard'
  | 'monitoring'
  | 'tank'
  | 'analytics'
  | 'control'
  | 'history'
  | 'settings';

interface NavItem {
  id: NavPageId;
  label: string;
  Icon: typeof LayoutDashboard;
  protected?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'monitoring', label: 'Live Monitoring', Icon: Activity },
  { id: 'tank', label: 'Water Tank', Icon: Container },
  { id: 'analytics', label: 'Sensor Analytics', Icon: BarChart3 },
  { id: 'control', label: 'Device Control', Icon: Sliders, protected: true },
  { id: 'history', label: 'History', Icon: History },
  { id: 'settings', label: 'Settings', Icon: Settings, protected: true },
];

interface LayoutShellProps {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  children: ReactNode;
}

export function LayoutShell({ activePage, onNavigate, children }: LayoutShellProps) {
  const {
    telemetry,
    publicConfig,
    authStatus,
    isRefreshing,
    refreshNow,
    logout,
  } = useIoT();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];
  const isDemoMode = publicConfig.mode === 'demo';
  const hasConnectionError = telemetry?.sourceStatus === 'CONNECTION_ERROR';

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/70 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-[#080F1E] border-r border-slate-800/90 flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          {/* Brand Block */}
          <div className="h-16 px-5 border-b border-slate-800/90 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
                <Container className="w-4 h-4" />
              </div>
              <span className="font-display font-bold text-sm tracking-tight text-white truncate">
                Smart Water Tank
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Menu */}
          <nav className="p-3 flex flex-col gap-1" aria-label="Primary Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.Icon;
              const isActive = item.id === activePage;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-cyan-300' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.protected && !authStatus.authenticated && (
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Hardware Specs Reference */}
        <div className="p-4 border-t border-slate-800/90 text-xs text-slate-400 space-y-1.5">
          <div className="font-medium text-slate-300">ESP32 Hardware Bus</div>
          <div className="font-mono text-[11px] text-slate-500 space-y-0.5">
            <div>HC-SR04: TRIG 5 · ECHO 18</div>
            <div>DHT22: DATA GPIO 4</div>
            <div>Interval: {publicConfig.sensorConfig.readingIntervalSec}s</div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/90 bg-[#080F1E]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-6">
          {/* Zone 1: Menu toggle + Active View Title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-white truncate">
              {activeNav.label}
            </h1>
          </div>

          {/* Zone 2: System Mode Summary */}
          <div className="hidden md:flex items-center gap-3 text-xs text-slate-300 whitespace-nowrap shrink-0">
            <span className={isDemoMode ? 'text-amber-300 font-semibold' : 'text-emerald-400 font-semibold'}>
              {isDemoMode ? 'DEMO MODE' : 'LIVE THINGSPEAK'}
            </span>
            <span className="text-slate-600">·</span>
            <span className="font-mono text-slate-400">
              Refresh {publicConfig.dashboardConfig.autoRefreshIntervalSec}s
            </span>
          </div>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            {authStatus.authenticated && (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Lock operator session"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Lock</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshNow()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sync Now</span>
            </button>
          </div>
        </header>

        {/* Honest Mode / Error Alert Banners */}
        {isDemoMode && (
          <div className="px-4 sm:px-6 lg:px-8 py-2.5 bg-amber-950/35 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>DEMO MODE:</strong> ThingSpeak Channel ID is not configured yet. Showing deterministic simulated ESP32 tank data and two-way ACK testing.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 whitespace-nowrap cursor-pointer"
            >
              Configure ThingSpeak
            </button>
          </div>
        )}

        {hasConnectionError && (
          <div className="px-4 sm:px-6 lg:px-8 py-2.5 bg-rose-950/50 border-b border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                <strong>CONNECTION ERROR:</strong> {telemetry?.errorMessage ?? 'Unable to reach ThingSpeak API.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="font-semibold text-rose-200 hover:text-white underline underline-offset-2 whitespace-nowrap cursor-pointer"
            >
              Check Settings
            </button>
          </div>
        )}

        {/* Viewport Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
