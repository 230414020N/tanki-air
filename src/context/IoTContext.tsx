import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import {
  DEFAULT_DASHBOARD_CONFIG,
  DEFAULT_SENSOR_CONFIG,
} from '../../shared/types.ts';
import type {
  ActivityEvent,
  CommandCode,
  CommandRecord,
  PublicSystemConfig,
  TelemetrySnapshot,
} from '../../shared/types.ts';
import { api } from '../services/api.ts';

interface IoTContextValue {
  telemetry: TelemetrySnapshot | null;
  publicConfig: PublicSystemConfig;
  activityEvents: ActivityEvent[];
  isLoading: boolean;
  isRefreshing: boolean;
  fetchError: string | null;
  refreshNow: (resultsCount?: number) => Promise<void>;
  dispatchCommand: (code: Exclude<CommandCode, 0>) => Promise<CommandRecord>;
  refreshPublicConfig: () => Promise<void>;
}

const IoTContext = createContext<IoTContextValue | null>(null);

const DEFAULT_PUBLIC_CONFIG: PublicSystemConfig = {
  mode: 'demo',
  monitoringConfigured: false,
  controlConfigured: false,
  sensorConfig: DEFAULT_SENSOR_CONFIG,
  dashboardConfig: DEFAULT_DASHBOARD_CONFIG,
};

export function IoTProvider({ children }: { children: ReactNode }) {
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicSystemConfig>(DEFAULT_PUBLIC_CONFIG);
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const resultsLimitRef = useRef(120);

  const refreshPublicConfig = useCallback(async () => {
    try {
      const cfg = await api.getPublicConfig();
      setPublicConfig(cfg);
    } catch {
      // Keep existing config on transient fetch error
    }
  }, []);

  const refreshNow = useCallback(async (resultsCount?: number) => {
    if (typeof resultsCount === 'number') {
      resultsLimitRef.current = resultsCount;
    }
    setIsRefreshing(true);
    try {
      const [snap, act] = await Promise.all([
        api.getTelemetry(resultsLimitRef.current),
        api.getActivity(),
      ]);
      setTelemetry(snap);
      setActivityEvents(act.events);
      setFetchError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch telemetry data.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicConfig();
    void refreshNow(120);
  }, [refreshPublicConfig, refreshNow]);

  const hasPendingAck = useMemo(() => {
    return (
      telemetry?.commands.some(
        (c) => c.status === 'PENDING' || c.status === 'RECEIVED',
      ) ?? false
    );
  }, [telemetry?.commands]);

  useEffect(() => {
    const baseMs = Math.max(5, publicConfig.dashboardConfig.autoRefreshIntervalSec) * 1000;
    const pollMs = hasPendingAck ? Math.min(baseMs, 3000) : baseMs;
    const timer = window.setInterval(() => {
      void refreshNow();
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [hasPendingAck, publicConfig.dashboardConfig.autoRefreshIntervalSec, refreshNow]);

  const dispatchCommand = useCallback(
    async (code: Exclude<CommandCode, 0>): Promise<CommandRecord> => {
      try {
        const res = await api.sendCommand(code);
        await refreshNow();
        return res.command;
      } catch (err) {
        await refreshNow();
        throw err;
      }
    },
    [refreshNow],
  );

  const value: IoTContextValue = {
    telemetry,
    publicConfig,
    activityEvents,
    isLoading,
    isRefreshing,
    fetchError,
    refreshNow,
    dispatchCommand,
    refreshPublicConfig,
  };

  return <IoTContext.Provider value={value}>{children}</IoTContext.Provider>;
}

export function useIoT(): IoTContextValue {
  const ctx = useContext(IoTContext);
  if (!ctx) {
    throw new Error('useIoT must be used inside IoTProvider');
  }
  return ctx;
}
