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
  AuthStatusResponse,
  CommandCode,
  CommandRecord,
  PublicSystemConfig,
  TelemetrySnapshot,
} from '../../shared/types.ts';
import { api, ApiError } from '../services/api.ts';

interface IoTContextValue {
  telemetry: TelemetrySnapshot | null;
  publicConfig: PublicSystemConfig;
  activityEvents: ActivityEvent[];
  authStatus: AuthStatusResponse;
  authToken: string | null;
  isLoading: boolean;
  isRefreshing: boolean;
  fetchError: string | null;
  refreshNow: (resultsCount?: number) => Promise<void>;
  setupAdminPassword: (password: string) => Promise<void>;
  login: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  dispatchCommand: (code: Exclude<CommandCode, 0>) => Promise<CommandRecord>;
  refreshAuthAndConfig: () => Promise<void>;
}

const IoTContext = createContext<IoTContextValue | null>(null);

const DEFAULT_PUBLIC_CONFIG: PublicSystemConfig = {
  mode: 'demo',
  monitoringConfigured: false,
  controlConfigured: false,
  sensorConfig: DEFAULT_SENSOR_CONFIG,
  dashboardConfig: DEFAULT_DASHBOARD_CONFIG,
};

const DEFAULT_AUTH_STATUS: AuthStatusResponse = {
  authenticated: false,
  needsSetup: false,
  envPasscodeActive: false,
  expiresAt: null,
};

export function IoTProvider({ children }: { children: ReactNode }) {
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [publicConfig, setPublicConfig] = useState<PublicSystemConfig>(DEFAULT_PUBLIC_CONFIG);
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse>(DEFAULT_AUTH_STATUS);
  // Bearer token held strictly in React memory (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const resultsLimitRef = useRef(120);

  const refreshAuthAndConfig = useCallback(async () => {
    try {
      const [cfg, auth] = await Promise.all([
        api.getPublicConfig(),
        api.getAuthStatus(authToken),
      ]);
      setPublicConfig(cfg);
      setAuthStatus(auth);
      if (authToken && !auth.authenticated) {
        setAuthToken(null);
      }
    } catch {
      // Keep existing state on transient config fetch error
    }
  }, [authToken]);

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
    void refreshAuthAndConfig();
    void refreshNow(120);
  }, [refreshAuthAndConfig, refreshNow]);

  // Adaptive polling: faster when waiting for an ESP32 ACK, otherwise configured refresh interval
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

  const setupAdminPassword = useCallback(
    async (password: string) => {
      const res = await api.setupAdminPassword(password);
      setAuthToken(res.token);
      setAuthStatus({
        authenticated: true,
        needsSetup: false,
        envPasscodeActive: false,
        expiresAt: res.expiresAt,
      });
    },
    [],
  );

  const login = useCallback(async (password: string) => {
    const res = await api.login(password);
    setAuthToken(res.token);
    setAuthStatus((prev) => ({
      ...prev,
      authenticated: true,
      needsSetup: false,
      expiresAt: res.expiresAt,
    }));
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout(authToken);
    } finally {
      setAuthToken(null);
      setAuthStatus((prev) => ({
        ...prev,
        authenticated: false,
        expiresAt: null,
      }));
    }
  }, [authToken]);

  const dispatchCommand = useCallback(
    async (code: Exclude<CommandCode, 0>): Promise<CommandRecord> => {
      if (!authToken) {
        throw new ApiError(401, 'Sign in required to send commands to ESP32.');
      }
      try {
        const res = await api.sendCommand(code, authToken);
        await refreshNow();
        return res.command;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setAuthToken(null);
          setAuthStatus((prev) => ({ ...prev, authenticated: false, expiresAt: null }));
        }
        await refreshNow();
        throw err;
      }
    },
    [authToken, refreshNow],
  );

  const value: IoTContextValue = {
    telemetry,
    publicConfig,
    activityEvents,
    authStatus,
    authToken,
    isLoading,
    isRefreshing,
    fetchError,
    refreshNow,
    setupAdminPassword,
    login,
    logout,
    dispatchCommand,
    refreshAuthAndConfig,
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
