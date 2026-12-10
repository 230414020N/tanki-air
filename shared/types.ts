export type CommandCode = 0 | 1 | 2 | 3 | 4 | 5;

export type CommandName =
  | 'IDLE'
  | 'ENABLE'
  | 'DISABLE'
  | 'RESET'
  | 'AUTO_MODE'
  | 'MANUAL_MODE';

export type CommandStatus =
  | 'PENDING'
  | 'RECEIVED'
  | 'EXECUTED'
  | 'FAILED'
  | 'TIMEOUT';

export type DeviceControlMode = 'AUTO' | 'MANUAL';

export type TankLevelCategory = 'EMPTY' | 'LOW' | 'NORMAL' | 'HIGH' | 'FULL';

export type TelemetryDataSource =
  | 'THINGSPEAK_LIVE'
  | 'DEMO_MODE'
  | 'CONNECTION_ERROR'
  | 'NO_DATA';

export interface SensorReading {
  entryId: number;
  timestamp: string;
  temperature: number | null;
  waterLevel: number | null;
  humidity: number | null;
  distanceCm: number | null;
}

export interface CommandRecord {
  commandId: number;
  commandCode: CommandCode;
  commandName: CommandName;
  label: string;
  status: CommandStatus;
  apiAccepted: boolean;
  thingSpeakEntryId: number | null;
  createdAt: string;
  updatedAt: string;
  ackAt: string | null;
  executionResult: string | null;
  deviceResponse: string | null;
  source: 'THINGSPEAK' | 'DEMO';
}

export interface DeviceHealthStatus {
  esp32Online: boolean;
  connectionState: 'ONLINE' | 'DELAYED' | 'OFFLINE';
  wifiConnected: boolean;
  thingSpeakConnected: boolean;
  systemEnabled: boolean;
  operatingMode: DeviceControlMode;
  lastDataReceived: string | null;
  dataAgeSeconds: number | null;
  lastCommand: CommandRecord | null;
  deviceResponse: string | null;
}

export interface SensorConfig {
  emptyDistanceCm: number;
  fullDistanceCm: number;
  alphaFilter: number;
  readingIntervalSec: number;
}

export interface DashboardConfig {
  autoRefreshIntervalSec: number;
  tankCapacityLiters: number;
  tempWarningThresholdC: number;
  humidityWarningThresholdPct: number;
  lowWaterAlertThresholdPct: number;
  commandTimeoutSec: number;
}

export interface ThingSpeakPublicSettings {
  channelId: string;
  controlChannelId: string;
  hasReadApiKey: boolean;
  readApiKeyMasked: string;
  hasWriteApiKey: boolean;
  writeApiKeyMasked: string;
  hasControlReadApiKey: boolean;
  controlReadApiKeyMasked: string;
  hasControlWriteApiKey: boolean;
  controlWriteApiKeyMasked: string;
  useSameChannelForControl: boolean;
}

export interface PublicSystemConfig {
  mode: 'demo' | 'live';
  monitoringConfigured: boolean;
  controlConfigured: boolean;
  sensorConfig: SensorConfig;
  dashboardConfig: DashboardConfig;
}

export interface TelemetrySnapshot {
  mode: 'demo' | 'live';
  sourceStatus: TelemetryDataSource;
  errorMessage: string | null;
  channelName: string | null;
  latest: SensorReading | null;
  history: SensorReading[];
  deviceStatus: DeviceHealthStatus;
  commands: CommandRecord[];
  fetchedAt: string;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  type: 'COMMAND' | 'DEVICE' | 'ALERT' | 'SYSTEM';
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';
  title: string;
  detail: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  needsSetup: boolean;
  envPasscodeActive: boolean;
  expiresAt: string | null;
}

export interface SettingsPayload {
  thingSpeak: ThingSpeakPublicSettings;
  sensor: SensorConfig;
  dashboard: DashboardConfig;
}

export interface SettingsUpdateRequest {
  thingSpeak?: {
    channelId?: string;
    readApiKey?: string;
    writeApiKey?: string;
    clearReadApiKey?: boolean;
    clearWriteApiKey?: boolean;
    controlChannelId?: string;
    controlReadApiKey?: string;
    controlWriteApiKey?: string;
    clearControlReadApiKey?: boolean;
    clearControlWriteApiKey?: boolean;
    useSameChannelForControl?: boolean;
  };
  sensor?: Partial<SensorConfig>;
  dashboard?: Partial<DashboardConfig>;
}

export interface TestConnectionResponse {
  monitoring: {
    configured: boolean;
    ok: boolean;
    channelName: string | null;
    lastEntryId: number | null;
    lastUpdatedAt: string | null;
    latencyMs: number | null;
    message: string;
  };
  control: {
    configured: boolean;
    ok: boolean;
    channelName: string | null;
    lastEntryId: number | null;
    lastUpdatedAt: string | null;
    latencyMs: number | null;
    message: string;
  };
}

export const DEFAULT_SENSOR_CONFIG: SensorConfig = {
  emptyDistanceCm: 35,
  fullDistanceCm: 8,
  alphaFilter: 0.25,
  readingIntervalSec: 20,
};

export const DEFAULT_DASHBOARD_CONFIG: DashboardConfig = {
  autoRefreshIntervalSec: 20,
  tankCapacityLiters: 1000,
  tempWarningThresholdC: 38,
  humidityWarningThresholdPct: 85,
  lowWaterAlertThresholdPct: 20,
  commandTimeoutSec: 60,
};

export const COMMAND_DEFINITIONS: Record<
  Exclude<CommandCode, 0>,
  { name: Exclude<CommandName, 'IDLE'>; label: string; description: string; critical: boolean }
> = {
  1: {
    name: 'ENABLE',
    label: 'Enable System',
    description: 'Activate ESP32 water level monitoring and pump relay control loop.',
    critical: true,
  },
  2: {
    name: 'DISABLE',
    label: 'Disable System',
    description: 'Suspend automated pump actuation and place controller into standby.',
    critical: true,
  },
  3: {
    name: 'RESET',
    label: 'Reset Device',
    description: 'Trigger a soft reboot on ESP32 and re-initialize WiFi and sensor buses.',
    critical: true,
  },
  4: {
    name: 'AUTO_MODE',
    label: 'Auto Mode',
    description: 'Switch ESP32 control logic to automatic threshold-based tank regulation.',
    critical: false,
  },
  5: {
    name: 'MANUAL_MODE',
    label: 'Manual Mode',
    description: 'Switch ESP32 control logic to manual operator override mode.',
    critical: true,
  },
};

export function clampWaterLevel(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.max(0, Math.min(100, Number(percent.toFixed(1))));
}

export function calculateWaterLevelFromDistance(
  distanceCm: number,
  emptyDistanceCm: number,
  fullDistanceCm: number,
): number {
  const span = emptyDistanceCm - fullDistanceCm;
  if (span <= 0) return 0;
  const raw = ((emptyDistanceCm - distanceCm) / span) * 100;
  return clampWaterLevel(raw);
}

export function calculateDistanceFromWaterLevel(
  waterLevelPct: number,
  emptyDistanceCm: number,
  fullDistanceCm: number,
): number {
  const clamped = clampWaterLevel(waterLevelPct);
  const span = emptyDistanceCm - fullDistanceCm;
  const dist = emptyDistanceCm - (clamped / 100) * span;
  return Number(Math.max(0, dist).toFixed(2));
}

export function getTankLevelCategory(waterLevelPct: number | null): {
  category: TankLevelCategory;
  label: string;
  tone: 'critical' | 'warning' | 'normal' | 'optimal';
} {
  if (waterLevelPct === null || !Number.isFinite(waterLevelPct)) {
    return { category: 'EMPTY', label: 'NO DATA', tone: 'critical' };
  }
  if (waterLevelPct <= 5) {
    return { category: 'EMPTY', label: 'EMPTY', tone: 'critical' };
  }
  if (waterLevelPct <= 20) {
    return { category: 'EMPTY', label: 'CRITICAL / EMPTY', tone: 'critical' };
  }
  if (waterLevelPct <= 40) {
    return { category: 'LOW', label: 'LOW', tone: 'warning' };
  }
  if (waterLevelPct <= 80) {
    return { category: 'NORMAL', label: 'NORMAL', tone: 'normal' };
  }
  if (waterLevelPct >= 95) {
    return { category: 'FULL', label: 'FULL', tone: 'optimal' };
  }
  return { category: 'HIGH', label: 'HIGH / FULL', tone: 'optimal' };
}
