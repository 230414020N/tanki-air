import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  COMMAND_DEFINITIONS,
  DEFAULT_DASHBOARD_CONFIG,
  DEFAULT_SENSOR_CONFIG,
  calculateDistanceFromWaterLevel,
  clampWaterLevel,
} from './shared/types.ts';
import type {
  ActivityEvent,
  AuthStatusResponse,
  CommandCode,
  CommandRecord,
  DashboardConfig,
  DeviceControlMode,
  DeviceHealthStatus,
  PublicSystemConfig,
  SensorConfig,
  SensorReading,
  SettingsPayload,
  SettingsUpdateRequest,
  TelemetrySnapshot,
  TestConnectionResponse,
} from './shared/types.ts';

interface StoredThingSpeakSecrets {
  channelId: string;
  readApiKey: string;
  writeApiKey: string;
  controlChannelId: string;
  controlReadApiKey: string;
  controlWriteApiKey: string;
  useSameChannelForControl: boolean;
}

interface PersistedState {
  adminPasswordHash: string | null;
  thingSpeak: StoredThingSpeakSecrets;
  sensor: SensorConfig;
  dashboard: DashboardConfig;
  nextCommandId: number;
  commands: CommandRecord[];
  activityEvents: ActivityEvent[];
  deviceControlState: {
    systemEnabled: boolean;
    operatingMode: DeviceControlMode;
    deviceResponse: string | null;
  };
}

interface ThingSpeakChannelInfo {
  id?: number;
  name?: string;
  last_entry_id?: number;
  updated_at?: string;
}

interface ThingSpeakFeedEntry {
  created_at: string;
  entry_id: number;
  field1?: string | null;
  field2?: string | null;
  field3?: string | null;
  field4?: string | null;
  field5?: string | null;
  field6?: string | null;
}

interface ThingSpeakFeedsResponse {
  channel?: ThingSpeakChannelInfo;
  feeds?: ThingSpeakFeedEntry[];
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.resolve(DATA_DIR, 'iot-state.json');
const THINGSPEAK_BASE_URL = 'https://api.thingspeak.com';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const revokedTokens = new Map<string, number>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function createInitialState(): PersistedState {
  return {
    adminPasswordHash: null,
    thingSpeak: {
      channelId: (process.env.THINGSPEAK_CHANNEL_ID ?? '').trim(),
      readApiKey: (process.env.THINGSPEAK_READ_API_KEY ?? '').trim(),
      writeApiKey: (process.env.THINGSPEAK_WRITE_API_KEY ?? '').trim(),
      controlChannelId: (process.env.THINGSPEAK_CONTROL_CHANNEL_ID ?? '').trim(),
      controlReadApiKey: (process.env.THINGSPEAK_CONTROL_READ_API_KEY ?? '').trim(),
      controlWriteApiKey: (process.env.THINGSPEAK_CONTROL_WRITE_API_KEY ?? '').trim(),
      useSameChannelForControl: false,
    },
    sensor: { ...DEFAULT_SENSOR_CONFIG },
    dashboard: { ...DEFAULT_DASHBOARD_CONFIG },
    nextCommandId: 1001,
    commands: [],
    activityEvents: [],
    deviceControlState: {
      systemEnabled: true,
      operatingMode: 'AUTO',
      deviceResponse: 'SYSTEM_READY',
    },
  };
}

function loadState(): PersistedState {
  ensureDataDir();
  if (!fs.existsSync(STATE_FILE)) {
    const initial = createInitialState();
    saveState(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const defaults = createInitialState();
    return {
      adminPasswordHash: parsed.adminPasswordHash ?? null,
      thingSpeak: { ...defaults.thingSpeak, ...(parsed.thingSpeak ?? {}) },
      sensor: { ...defaults.sensor, ...(parsed.sensor ?? {}) },
      dashboard: { ...defaults.dashboard, ...(parsed.dashboard ?? {}) },
      nextCommandId:
        typeof parsed.nextCommandId === 'number' && parsed.nextCommandId >= 1000
          ? parsed.nextCommandId
          : 1001,
      commands: Array.isArray(parsed.commands) ? parsed.commands.slice(0, 200) : [],
      activityEvents: Array.isArray(parsed.activityEvents)
        ? parsed.activityEvents.slice(0, 200)
        : [],
      deviceControlState: {
        ...defaults.deviceControlState,
        ...(parsed.deviceControlState ?? {}),
      },
    };
  } catch {
    const fallback = createInitialState();
    saveState(fallback);
    return fallback;
  }
}

function saveState(nextState: PersistedState): void {
  ensureDataDir();
  const tempPath = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(nextState, null, 2), 'utf8');
  fs.renameSync(tempPath, STATE_FILE);
}

const state = loadState();

function pushActivityEvent(
  type: ActivityEvent['type'],
  severity: ActivityEvent['severity'],
  title: string,
  detail: string,
): void {
  const event: ActivityEvent = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    type,
    severity,
    title,
    detail,
  };
  state.activityEvents.unshift(event);
  if (state.activityEvents.length > 200) {
    state.activityEvents = state.activityEvents.slice(0, 200);
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexDigest] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexDigest, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPasscode(candidate: string): boolean {
  const configured = (process.env.ADMIN_PASSCODE ?? '').trim();
  if (!configured) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

function createSessionToken(): { token: string; expiresAt: string } {
  const expMs = Date.now() + TOKEN_TTL_MS;
  const payloadObj = {
    sub: 'operator',
    jti: crypto.randomBytes(12).toString('hex'),
    exp: expMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(expMs).toISOString(),
  };
}

function verifySessionToken(
  token: string,
): { valid: true; expiresAt: string; jti: string } | { valid: false } {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) revokedTokens.delete(jti);
  }

  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      jti?: string;
      exp?: number;
    };
    if (!parsed.exp || parsed.exp <= now || !parsed.jti) {
      return { valid: false };
    }
    if (revokedTokens.has(parsed.jti)) {
      return { valid: false };
    }
    return {
      valid: true,
      expiresAt: new Date(parsed.exp).toISOString(),
      jti: parsed.jti,
    };
  } catch {
    return { valid: false };
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required for this operation.' });
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified.valid) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  next();
}

function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 4) return '••••';
  return `••••${secret.slice(-4)}`;
}

function isValidChannelId(value: string): boolean {
  return value === '' || /^\d{1,12}$/.test(value);
}

function isMonitoringConfigured(): boolean {
  return /^\d{1,12}$/.test(state.thingSpeak.channelId);
}

function getEffectiveControlConfig(): {
  channelId: string;
  readApiKey: string;
  writeApiKey: string;
} {
  if (state.thingSpeak.useSameChannelForControl) {
    return {
      channelId: state.thingSpeak.channelId,
      readApiKey: state.thingSpeak.readApiKey,
      writeApiKey: state.thingSpeak.writeApiKey,
    };
  }
  return {
    channelId: state.thingSpeak.controlChannelId,
    readApiKey: state.thingSpeak.controlReadApiKey,
    writeApiKey: state.thingSpeak.controlWriteApiKey,
  };
}

function isControlConfigured(): boolean {
  const ctrl = getEffectiveControlConfig();
  return /^\d{1,12}$/.test(ctrl.channelId);
}

// ============================================================================
// Deterministic Physical Demo Simulation (Only when ThingSpeak is unconfigured)
// ============================================================================

interface DemoSimState {
  history: SensorReading[];
  lastTickMs: number;
  nextEntryId: number;
  currentWaterLevel: number;
  pumpFilling: boolean;
  esp32RebootingUntilMs: number;
  emaWaterLevel: number;
  initialized: boolean;
}

const demoSim: DemoSimState = {
  history: [],
  lastTickMs: 0,
  nextEntryId: 1,
  currentWaterLevel: 64.2,
  pumpFilling: true,
  esp32RebootingUntilMs: 0,
  emaWaterLevel: 64.2,
  initialized: false,
};

function computeDemoPoint(timestampMs: number, entryId: number): SensorReading {
  const minutes = timestampMs / 60000;
  // Deterministic physical oscillation for temperature and humidity
  const temperature = Number(
    (27.4 + Math.sin(minutes * 0.14) * 1.9 + Math.cos(minutes * 0.05) * 0.7).toFixed(1),
  );
  const humidity = Number(
    (61.5 + Math.cos(minutes * 0.11) * 5.8 - Math.sin(minutes * 0.06) * 2.1).toFixed(1),
  );

  // Tank dynamics based on systemEnabled & operatingMode
  if (state.deviceControlState.systemEnabled) {
    if (state.deviceControlState.operatingMode === 'AUTO') {
      if (demoSim.currentWaterLevel <= 32) demoSim.pumpFilling = true;
      if (demoSim.currentWaterLevel >= 86) demoSim.pumpFilling = false;
      demoSim.currentWaterLevel += demoSim.pumpFilling ? 0.85 : -0.55;
    } else {
      // Manual mode holds near steady with slow natural draw
      demoSim.currentWaterLevel -= 0.18;
    }
  } else {
    // System disabled: gentle natural consumption drain
    demoSim.currentWaterLevel -= 0.25;
  }

  demoSim.currentWaterLevel = Math.max(8, Math.min(96, demoSim.currentWaterLevel));
  const alpha = state.sensor.alphaFilter;
  demoSim.emaWaterLevel =
    alpha * demoSim.currentWaterLevel + (1 - alpha) * demoSim.emaWaterLevel;

  const waterLevel = clampWaterLevel(demoSim.emaWaterLevel);
  const distanceCm = calculateDistanceFromWaterLevel(
    waterLevel,
    state.sensor.emptyDistanceCm,
    state.sensor.fullDistanceCm,
  );

  return {
    entryId,
    timestamp: new Date(timestampMs).toISOString(),
    temperature,
    waterLevel,
    humidity,
    distanceCm,
  };
}

function ensureDemoSimulation(): void {
  const now = Date.now();
  const intervalMs = Math.max(5, state.sensor.readingIntervalSec) * 1000;

  if (!demoSim.initialized) {
    const totalSeedPoints = 72;
    const startMs = now - totalSeedPoints * intervalMs;
    demoSim.currentWaterLevel = 54.0;
    demoSim.emaWaterLevel = 54.0;
    demoSim.pumpFilling = true;
    demoSim.history = [];
    for (let i = 0; i <= totalSeedPoints; i++) {
      const ts = startMs + i * intervalMs;
      demoSim.history.push(computeDemoPoint(ts, demoSim.nextEntryId++));
    }
    demoSim.lastTickMs = now;
    demoSim.initialized = true;
    return;
  }

  if (now < demoSim.esp32RebootingUntilMs) {
    return;
  }

  while (now - demoSim.lastTickMs >= intervalMs) {
    demoSim.lastTickMs += intervalMs;
    const point = computeDemoPoint(demoSim.lastTickMs, demoSim.nextEntryId++);
    demoSim.history.push(point);
    if (demoSim.history.length > 360) {
      demoSim.history.shift();
    }
  }
}

// ============================================================================
// ThingSpeak REST Helpers
// ============================================================================

async function fetchThingSpeakChannel(
  channelId: string,
  readApiKey: string,
  results: number,
): Promise<{
  ok: boolean;
  latencyMs: number;
  data?: ThingSpeakFeedsResponse;
  error?: string;
}> {
  const started = Date.now();
  const url = new URL(`${THINGSPEAK_BASE_URL}/channels/${channelId}/feeds.json`);
  url.searchParams.set('results', String(results));
  if (readApiKey) {
    url.searchParams.set('api_key', readApiKey);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      return {
        ok: false,
        latencyMs,
        error: `ThingSpeak returned HTTP ${resp.status}${text ? `: ${text.slice(0, 120)}` : ''}`,
      };
    }

    const json = (await resp.json()) as ThingSpeakFeedsResponse;
    return { ok: true, latencyMs, data: json };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'ThingSpeak request timed out after 9 seconds.'
        : err instanceof Error
          ? err.message
          : 'Network error contacting ThingSpeak.';
    return { ok: false, latencyMs, error: message };
  } finally {
    clearTimeout(timer);
  }
}

function parseNumericField(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function mapThingSpeakFeedToReading(feed: ThingSpeakFeedEntry): SensorReading {
  const temperature = parseNumericField(feed.field1);
  const rawLevel = parseNumericField(feed.field2);
  const waterLevel = rawLevel !== null ? clampWaterLevel(rawLevel) : null;
  const humidity = parseNumericField(feed.field3);

  const explicitDistance = parseNumericField(feed.field4);
  const distanceCm =
    explicitDistance !== null
      ? Number(explicitDistance.toFixed(2))
      : waterLevel !== null
        ? calculateDistanceFromWaterLevel(
            waterLevel,
            state.sensor.emptyDistanceCm,
            state.sensor.fullDistanceCm,
          )
        : null;

  return {
    entryId: feed.entry_id,
    timestamp: feed.created_at,
    temperature: temperature !== null ? Number(temperature.toFixed(2)) : null,
    waterLevel,
    humidity: humidity !== null ? Number(humidity.toFixed(2)) : null,
    distanceCm,
  };
}

function reconcileCommandTimeouts(): boolean {
  let changed = false;
  const timeoutMs = Math.max(15, state.dashboard.commandTimeoutSec) * 1000;
  const now = Date.now();

  for (const cmd of state.commands) {
    if (cmd.status === 'PENDING' || cmd.status === 'RECEIVED') {
      const createdMs = Date.parse(cmd.createdAt);
      if (Number.isFinite(createdMs) && now - createdMs > timeoutMs) {
        cmd.status = 'TIMEOUT';
        cmd.updatedAt = new Date().toISOString();
        cmd.executionResult = `No ESP32 acknowledgment within ${state.dashboard.commandTimeoutSec}s window.`;
        changed = true;
        pushActivityEvent(
          'COMMAND',
          'WARNING',
          `Command #${cmd.commandId} timed out`,
          `${cmd.label} did not receive ESP32 ACK within ${state.dashboard.commandTimeoutSec}s.`,
        );
      }
    }
  }
  return changed;
}

function applyCommandEffectToDeviceState(commandCode: CommandCode, responseText: string | null): void {
  if (commandCode === 1) {
    state.deviceControlState.systemEnabled = true;
  } else if (commandCode === 2) {
    state.deviceControlState.systemEnabled = false;
  } else if (commandCode === 4) {
    state.deviceControlState.operatingMode = 'AUTO';
  } else if (commandCode === 5) {
    state.deviceControlState.operatingMode = 'MANUAL';
  }
  if (responseText) {
    state.deviceControlState.deviceResponse = responseText;
  }
}

function reconcileControlChannelFeeds(feeds: ThingSpeakFeedEntry[]): boolean {
  let changed = false;
  // Scan chronologically so latest state wins
  const ordered = [...feeds].sort((a, b) => a.entry_id - b.entry_id);

  for (const feed of ordered) {
    const ackCmdId = parseNumericField(feed.field3);
    const ackStatusCode = parseNumericField(feed.field4);
    const deviceStateField = feed.field5 ? String(feed.field5).trim() : '';
    const deviceRespField = feed.field6 ? String(feed.field6).trim() : '';

    if (deviceStateField) {
      const upper = deviceStateField.toUpperCase();
      if (upper.includes('DISABLED') || upper === '0') {
        state.deviceControlState.systemEnabled = false;
      } else if (upper.includes('ENABLED') || upper === '1' || upper === '2') {
        state.deviceControlState.systemEnabled = true;
      }
      if (upper.includes('MANUAL') || upper === '2') {
        state.deviceControlState.operatingMode = 'MANUAL';
      } else if (upper.includes('AUTO') || upper === '1') {
        state.deviceControlState.operatingMode = 'AUTO';
      }
    }
    if (deviceRespField) {
      state.deviceControlState.deviceResponse = deviceRespField;
    }

    if (ackCmdId !== null && ackStatusCode !== null) {
      const cmd = state.commands.find((c) => c.commandId === Math.round(ackCmdId));
      if (cmd && cmd.status !== 'EXECUTED' && cmd.status !== 'FAILED') {
        if (ackStatusCode === 1 && cmd.status === 'PENDING') {
          cmd.status = 'RECEIVED';
          cmd.updatedAt = feed.created_at || new Date().toISOString();
          cmd.deviceResponse = deviceRespField || 'ESP32 received command';
          cmd.executionResult = 'Command polled by ESP32; executing.';
          changed = true;
          pushActivityEvent(
            'COMMAND',
            'INFO',
            `Command #${cmd.commandId} received by ESP32`,
            `${cmd.label} acknowledged as RECEIVED.`,
          );
        } else if (ackStatusCode === 2) {
          cmd.status = 'EXECUTED';
          cmd.updatedAt = feed.created_at || new Date().toISOString();
          cmd.ackAt = feed.created_at || new Date().toISOString();
          cmd.deviceResponse = deviceRespField || 'OK';
          cmd.executionResult = 'Executed and confirmed by ESP32.';
          applyCommandEffectToDeviceState(cmd.commandCode, cmd.deviceResponse);
          changed = true;
          pushActivityEvent(
            'COMMAND',
            'SUCCESS',
            `Command #${cmd.commandId} executed`,
            `${cmd.label} confirmed by ESP32 (${cmd.deviceResponse}).`,
          );
        } else if (ackStatusCode === 3) {
          cmd.status = 'FAILED';
          cmd.updatedAt = feed.created_at || new Date().toISOString();
          cmd.ackAt = feed.created_at || new Date().toISOString();
          cmd.deviceResponse = deviceRespField || 'EXECUTION_FAILED';
          cmd.executionResult = `ESP32 reported failure: ${cmd.deviceResponse}`;
          changed = true;
          pushActivityEvent(
            'COMMAND',
            'CRITICAL',
            `Command #${cmd.commandId} failed on ESP32`,
            cmd.executionResult,
          );
        }
      }
    }
  }
  return changed;
}

function deriveDeviceHealth(
  latest: SensorReading | null,
  thingSpeakConnected: boolean,
  isDemo: boolean,
): DeviceHealthStatus {
  const now = Date.now();
  const interval = Math.max(5, state.sensor.readingIntervalSec);

  if (isDemo && now < demoSim.esp32RebootingUntilMs) {
    return {
      esp32Online: false,
      connectionState: 'OFFLINE',
      wifiConnected: false,
      thingSpeakConnected: true,
      systemEnabled: state.deviceControlState.systemEnabled,
      operatingMode: state.deviceControlState.operatingMode,
      lastDataReceived: latest?.timestamp ?? null,
      dataAgeSeconds: latest ? Math.max(0, Math.round((now - Date.parse(latest.timestamp)) / 1000)) : null,
      lastCommand: state.commands[0] ?? null,
      deviceResponse: 'REBOOTING_ESP32',
    };
  }

  let dataAgeSeconds: number | null = null;
  let connectionState: DeviceHealthStatus['connectionState'] = 'OFFLINE';
  let esp32Online = false;

  if (latest?.timestamp) {
    const tsMs = Date.parse(latest.timestamp);
    if (Number.isFinite(tsMs)) {
      dataAgeSeconds = Math.max(0, Math.round((now - tsMs) / 1000));
      if (dataAgeSeconds <= interval * 2.5) {
        connectionState = 'ONLINE';
        esp32Online = true;
      } else if (dataAgeSeconds <= interval * 5) {
        connectionState = 'DELAYED';
        esp32Online = true;
      } else {
        connectionState = 'OFFLINE';
        esp32Online = false;
      }
    }
  }

  return {
    esp32Online,
    connectionState,
    wifiConnected: esp32Online,
    thingSpeakConnected,
    systemEnabled: state.deviceControlState.systemEnabled,
    operatingMode: state.deviceControlState.operatingMode,
    lastDataReceived: latest?.timestamp ?? null,
    dataAgeSeconds,
    lastCommand: state.commands[0] ?? null,
    deviceResponse: state.deviceControlState.deviceResponse,
  };
}

function scheduleDemoCommandAck(commandId: number, commandCode: CommandCode): void {
  const cmdLabel = COMMAND_DEFINITIONS[commandCode as Exclude<CommandCode, 0>].label;

  setTimeout(() => {
    const target = state.commands.find((c) => c.commandId === commandId);
    if (!target || target.status !== 'PENDING') return;
    target.status = 'RECEIVED';
    target.updatedAt = new Date().toISOString();
    target.deviceResponse = 'POLLED_BY_ESP32_DEMO';
    target.executionResult = 'Simulated ESP32 polled command; executing.';
    saveState(state);
  }, 1800);

  setTimeout(() => {
    const target = state.commands.find((c) => c.commandId === commandId);
    if (!target || (target.status !== 'PENDING' && target.status !== 'RECEIVED')) return;

    const nowIso = new Date().toISOString();
    target.status = 'EXECUTED';
    target.updatedAt = nowIso;
    target.ackAt = nowIso;

    let responseCode = 'OK';
    if (commandCode === 1) responseCode = 'SYSTEM_ENABLED';
    if (commandCode === 2) responseCode = 'SYSTEM_DISABLED';
    if (commandCode === 3) {
      responseCode = 'RESET_COMPLETE';
      demoSim.esp32RebootingUntilMs = Date.now() + 3000;
    }
    if (commandCode === 4) responseCode = 'MODE_AUTO_ACTIVE';
    if (commandCode === 5) responseCode = 'MODE_MANUAL_ACTIVE';

    target.deviceResponse = responseCode;
    target.executionResult = `${cmdLabel} executed and acknowledged by simulated ESP32.`;
    applyCommandEffectToDeviceState(commandCode, responseCode);
    pushActivityEvent(
      'COMMAND',
      'SUCCESS',
      `Command #${commandId} executed (Demo)`,
      `${cmdLabel} confirmed with response ${responseCode}.`,
    );
    saveState(state);
  }, 4200);
}

// ============================================================================
// Express App & API Routes
// ============================================================================

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Auth status
  app.get('/api/auth/status', (req, res) => {
    const envPasscodeActive = Boolean((process.env.ADMIN_PASSCODE ?? '').trim());
    const needsSetup = !envPasscodeActive && !state.adminPasswordHash;
    const token = extractBearerToken(req);
    const verified = token ? verifySessionToken(token) : { valid: false as const };

    const payload: AuthStatusResponse = {
      authenticated: verified.valid,
      needsSetup,
      envPasscodeActive,
      expiresAt: verified.valid ? verified.expiresAt : null,
    };
    res.json(payload);
  });

  // First-run admin password setup (disabled if ADMIN_PASSCODE env or already claimed)
  app.post('/api/auth/setup', (req, res) => {
    const envPasscodeActive = Boolean((process.env.ADMIN_PASSCODE ?? '').trim());
    if (envPasscodeActive) {
      res.status(403).json({
        error: 'Admin passcode is managed via environment configuration.',
      });
      return;
    }
    if (state.adminPasswordHash) {
      res.status(409).json({
        error: 'Admin password has already been configured. Please sign in.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({
        error: 'Password must be between 6 and 128 characters.',
      });
      return;
    }

    state.adminPasswordHash = hashPassword(password);
    pushActivityEvent(
      'SYSTEM',
      'INFO',
      'Operator credentials initialized',
      'Admin passcode claimed for Device Control and Settings access.',
    );
    saveState(state);

    const session = createSessionToken();
    res.status(201).json(session);
  });

  // Operator login
  app.post('/api/auth/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    const envPasscodeActive = Boolean((process.env.ADMIN_PASSCODE ?? '').trim());
    let valid = false;

    if (envPasscodeActive) {
      valid = verifyEnvPasscode(password);
    } else if (state.adminPasswordHash) {
      valid = verifyPasswordHash(password, state.adminPasswordHash);
    } else {
      res.status(409).json({ error: 'Initial admin setup required before sign in.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid operator passcode.' });
      return;
    }

    const session = createSessionToken();
    res.json(session);
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifySessionToken(token);
      if (verified.valid) {
        revokedTokens.set(verified.jti, Date.parse(verified.expiresAt));
      }
    }
    res.json({ ok: true });
  });

  // Public non-secret config for display/thresholds
  app.get('/api/public-config', (_req, res) => {
    const monitoringConfigured = isMonitoringConfigured();
    const controlConfigured = isControlConfigured();
    const payload: PublicSystemConfig = {
      mode: monitoringConfigured ? 'live' : 'demo',
      monitoringConfigured,
      controlConfigured,
      sensorConfig: state.sensor,
      dashboardConfig: state.dashboard,
    };
    res.json(payload);
  });

  // Live or Demo telemetry feed
  app.get('/api/telemetry', async (req, res) => {
    const rawResults = Number(req.query.results ?? 120);
    const results = Number.isFinite(rawResults)
      ? Math.max(10, Math.min(800, Math.round(rawResults)))
      : 120;

    let stateDirty = reconcileCommandTimeouts();

    if (!isMonitoringConfigured()) {
      ensureDemoSimulation();
      const slice = demoSim.history.slice(-results);
      const latest = slice.length > 0 ? slice[slice.length - 1] : null;
      const deviceStatus = deriveDeviceHealth(latest, true, true);

      if (stateDirty) saveState(state);

      const snapshot: TelemetrySnapshot = {
        mode: 'demo',
        sourceStatus: 'DEMO_MODE',
        errorMessage: null,
        channelName: 'Simulated ESP32 Tank Rig (Demo Mode)',
        latest,
        history: slice,
        deviceStatus,
        commands: state.commands.slice(0, 50),
        fetchedAt: new Date().toISOString(),
      };
      res.json(snapshot);
      return;
    }

    // LIVE THINGSPEAK MODE
    const monitoringResp = await fetchThingSpeakChannel(
      state.thingSpeak.channelId,
      state.thingSpeak.readApiKey,
      results,
    );

    // Also poll Control Channel if configured to reconcile ESP32 ACKs
    const ctrl = getEffectiveControlConfig();
    if (/^\d{1,12}$/.test(ctrl.channelId)) {
      const ctrlResp = await fetchThingSpeakChannel(ctrl.channelId, ctrl.readApiKey, 20);
      if (ctrlResp.ok && ctrlResp.data?.feeds) {
        if (reconcileControlChannelFeeds(ctrlResp.data.feeds)) {
          stateDirty = true;
        }
      }
    }

    if (stateDirty) {
      saveState(state);
    }

    if (!monitoringResp.ok) {
      const deviceStatus = deriveDeviceHealth(null, false, false);
      const snapshot: TelemetrySnapshot = {
        mode: 'live',
        sourceStatus: 'CONNECTION_ERROR',
        errorMessage:
          monitoringResp.error ?? 'Unable to reach ThingSpeak Monitoring Channel.',
        channelName: null,
        latest: null,
        history: [],
        deviceStatus,
        commands: state.commands.slice(0, 50),
        fetchedAt: new Date().toISOString(),
      };
      res.json(snapshot);
      return;
    }

    const feeds = monitoringResp.data?.feeds ?? [];
    const channelName = monitoringResp.data?.channel?.name ?? `Channel ${state.thingSpeak.channelId}`;
    const history = feeds.map(mapThingSpeakFeedToReading);
    const latest = history.length > 0 ? history[history.length - 1] : null;
    const deviceStatus = deriveDeviceHealth(latest, true, false);

    const snapshot: TelemetrySnapshot = {
      mode: 'live',
      sourceStatus: history.length > 0 ? 'THINGSPEAK_LIVE' : 'NO_DATA',
      errorMessage:
        history.length === 0
          ? 'Channel connected, but no sensor entries have been published yet.'
          : null,
      channelName,
      latest,
      history,
      deviceStatus,
      commands: state.commands.slice(0, 50),
      fetchedAt: new Date().toISOString(),
    };
    res.json(snapshot);
  });

  app.get('/api/activity', (_req, res) => {
    res.json({ events: state.activityEvents.slice(0, 100) });
  });

  // Two-Way Command Dispatch (Protected)
  app.post('/api/commands', requireAuth, async (req, res) => {
    const rawCode = Number(req.body?.commandCode);
    if (![1, 2, 3, 4, 5].includes(rawCode)) {
      res.status(400).json({
        error: 'Invalid commandCode. Allowed values: 1 (ENABLE), 2 (DISABLE), 3 (RESET), 4 (AUTO_MODE), 5 (MANUAL_MODE).',
      });
      return;
    }
    const commandCode = rawCode as Exclude<CommandCode, 0>;
    const def = COMMAND_DEFINITIONS[commandCode];
    const commandId = state.nextCommandId++;
    const nowIso = new Date().toISOString();

    if (!isMonitoringConfigured()) {
      // Demo Mode simulation
      const record: CommandRecord = {
        commandId,
        commandCode,
        commandName: def.name,
        label: def.label,
        status: 'PENDING',
        apiAccepted: true,
        thingSpeakEntryId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        ackAt: null,
        executionResult: 'Queued in Demo Control Channel; awaiting simulated ESP32 poll.',
        deviceResponse: null,
        source: 'DEMO',
      };
      state.commands.unshift(record);
      if (state.commands.length > 200) state.commands = state.commands.slice(0, 200);
      pushActivityEvent(
        'COMMAND',
        'INFO',
        `Command #${commandId} dispatched (Demo)`,
        `${def.label} (code ${commandCode}) queued for simulated ESP32.`,
      );
      saveState(state);
      scheduleDemoCommandAck(commandId, commandCode);
      res.status(202).json({ command: record });
      return;
    }

    // Live ThingSpeak Control Channel dispatch
    const ctrl = getEffectiveControlConfig();
    if (!/^\d{1,12}$/.test(ctrl.channelId) || !ctrl.writeApiKey) {
      res.status(400).json({
        error:
          'Control Channel ID and Control Write API Key must be configured in Settings before dispatching live commands.',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const tsRes = await fetch(`${THINGSPEAK_BASE_URL}/update.json`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          api_key: ctrl.writeApiKey,
          field1: commandCode,
          field2: commandId,
        }),
        signal: controller.signal,
      });

      const rawText = await tsRes.text();
      let parsedEntryId: number | null = null;
      let accepted = false;

      if (tsRes.ok && rawText.trim() !== '0') {
        try {
          const parsed = JSON.parse(rawText) as { entry_id?: number } | number;
          if (typeof parsed === 'number' && parsed > 0) {
            parsedEntryId = parsed;
            accepted = true;
          } else if (
            typeof parsed === 'object' &&
            parsed !== null &&
            typeof parsed.entry_id === 'number' &&
            parsed.entry_id > 0
          ) {
            parsedEntryId = parsed.entry_id;
            accepted = true;
          }
        } catch {
          const numeric = Number(rawText.trim());
          if (Number.isFinite(numeric) && numeric > 0) {
            parsedEntryId = numeric;
            accepted = true;
          }
        }
      }

      const record: CommandRecord = {
        commandId,
        commandCode,
        commandName: def.name,
        label: def.label,
        status: accepted ? 'PENDING' : 'FAILED',
        apiAccepted: accepted,
        thingSpeakEntryId: parsedEntryId,
        createdAt: nowIso,
        updatedAt: nowIso,
        ackAt: null,
        executionResult: accepted
          ? 'Written to ThingSpeak Control Channel. Awaiting ESP32 poll and ACK.'
          : `ThingSpeak rejected update (HTTP ${tsRes.status}, body: ${rawText.slice(0, 80)}). Note ThingSpeak enforces a 15-second minimum interval between writes on free channels.`,
        deviceResponse: null,
        source: 'THINGSPEAK',
      };

      state.commands.unshift(record);
      if (state.commands.length > 200) state.commands = state.commands.slice(0, 200);
      pushActivityEvent(
        'COMMAND',
        accepted ? 'INFO' : 'CRITICAL',
        accepted
          ? `Command #${commandId} sent to ThingSpeak`
          : `Command #${commandId} failed at ThingSpeak API`,
        record.executionResult ?? '',
      );
      saveState(state);

      res.status(accepted ? 202 : 502).json({ command: record });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Network failure dispatching command to ThingSpeak.';
      const record: CommandRecord = {
        commandId,
        commandCode,
        commandName: def.name,
        label: def.label,
        status: 'FAILED',
        apiAccepted: false,
        thingSpeakEntryId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        ackAt: null,
        executionResult: msg,
        deviceResponse: null,
        source: 'THINGSPEAK',
      };
      state.commands.unshift(record);
      saveState(state);
      res.status(502).json({ command: record, error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  // Protected Settings Read (masked keys only — never sends raw API keys to browser)
  app.get('/api/settings', requireAuth, (_req, res) => {
    const payload: SettingsPayload = {
      thingSpeak: {
        channelId: state.thingSpeak.channelId,
        controlChannelId: state.thingSpeak.controlChannelId,
        hasReadApiKey: Boolean(state.thingSpeak.readApiKey),
        readApiKeyMasked: maskSecret(state.thingSpeak.readApiKey),
        hasWriteApiKey: Boolean(state.thingSpeak.writeApiKey),
        writeApiKeyMasked: maskSecret(state.thingSpeak.writeApiKey),
        hasControlReadApiKey: Boolean(state.thingSpeak.controlReadApiKey),
        controlReadApiKeyMasked: maskSecret(state.thingSpeak.controlReadApiKey),
        hasControlWriteApiKey: Boolean(state.thingSpeak.controlWriteApiKey),
        controlWriteApiKeyMasked: maskSecret(state.thingSpeak.controlWriteApiKey),
        useSameChannelForControl: state.thingSpeak.useSameChannelForControl,
      },
      sensor: state.sensor,
      dashboard: state.dashboard,
    };
    res.json(payload);
  });

  // Protected Settings Update
  app.put('/api/settings', requireAuth, (req, res) => {
    const body = (req.body ?? {}) as SettingsUpdateRequest;

    if (body.thingSpeak) {
      const ts = body.thingSpeak;
      if (ts.channelId !== undefined) {
        const clean = ts.channelId.trim();
        if (!isValidChannelId(clean)) {
          res.status(400).json({ error: 'Monitoring Channel ID must be numeric.' });
          return;
        }
        state.thingSpeak.channelId = clean;
      }
      if (ts.controlChannelId !== undefined) {
        const clean = ts.controlChannelId.trim();
        if (!isValidChannelId(clean)) {
          res.status(400).json({ error: 'Control Channel ID must be numeric.' });
          return;
        }
        state.thingSpeak.controlChannelId = clean;
      }
      if (typeof ts.useSameChannelForControl === 'boolean') {
        state.thingSpeak.useSameChannelForControl = ts.useSameChannelForControl;
      }

      if (ts.clearReadApiKey) state.thingSpeak.readApiKey = '';
      else if (typeof ts.readApiKey === 'string' && ts.readApiKey.trim()) {
        state.thingSpeak.readApiKey = ts.readApiKey.trim();
      }

      if (ts.clearWriteApiKey) state.thingSpeak.writeApiKey = '';
      else if (typeof ts.writeApiKey === 'string' && ts.writeApiKey.trim()) {
        state.thingSpeak.writeApiKey = ts.writeApiKey.trim();
      }

      if (ts.clearControlReadApiKey) state.thingSpeak.controlReadApiKey = '';
      else if (typeof ts.controlReadApiKey === 'string' && ts.controlReadApiKey.trim()) {
        state.thingSpeak.controlReadApiKey = ts.controlReadApiKey.trim();
      }

      if (ts.clearControlWriteApiKey) state.thingSpeak.controlWriteApiKey = '';
      else if (typeof ts.controlWriteApiKey === 'string' && ts.controlWriteApiKey.trim()) {
        state.thingSpeak.controlWriteApiKey = ts.controlWriteApiKey.trim();
      }
    }

    if (body.sensor) {
      const nextEmpty =
        typeof body.sensor.emptyDistanceCm === 'number'
          ? body.sensor.emptyDistanceCm
          : state.sensor.emptyDistanceCm;
      const nextFull =
        typeof body.sensor.fullDistanceCm === 'number'
          ? body.sensor.fullDistanceCm
          : state.sensor.fullDistanceCm;
      const nextAlpha =
        typeof body.sensor.alphaFilter === 'number'
          ? body.sensor.alphaFilter
          : state.sensor.alphaFilter;
      const nextInterval =
        typeof body.sensor.readingIntervalSec === 'number'
          ? body.sensor.readingIntervalSec
          : state.sensor.readingIntervalSec;

      if (!Number.isFinite(nextEmpty) || !Number.isFinite(nextFull) || nextEmpty <= nextFull || nextFull < 1) {
        res.status(400).json({
          error: 'Empty Distance must be greater than Full Distance, and Full Distance must be at least 1 cm.',
        });
        return;
      }
      if (!Number.isFinite(nextAlpha) || nextAlpha <= 0 || nextAlpha > 1) {
        res.status(400).json({ error: 'EMA Filter Alpha must be between 0.01 and 1.0.' });
        return;
      }
      if (!Number.isFinite(nextInterval) || nextInterval < 15 || nextInterval > 3600) {
        res.status(400).json({ error: 'Reading Interval must be between 15 and 3600 seconds.' });
        return;
      }

      state.sensor = {
        emptyDistanceCm: Number(nextEmpty.toFixed(1)),
        fullDistanceCm: Number(nextFull.toFixed(1)),
        alphaFilter: Number(nextAlpha.toFixed(2)),
        readingIntervalSec: Math.round(nextInterval),
      };
    }

    if (body.dashboard) {
      const nextRefresh =
        typeof body.dashboard.autoRefreshIntervalSec === 'number'
          ? body.dashboard.autoRefreshIntervalSec
          : state.dashboard.autoRefreshIntervalSec;
      const nextCap =
        typeof body.dashboard.tankCapacityLiters === 'number'
          ? body.dashboard.tankCapacityLiters
          : state.dashboard.tankCapacityLiters;
      const nextTempWarn =
        typeof body.dashboard.tempWarningThresholdC === 'number'
          ? body.dashboard.tempWarningThresholdC
          : state.dashboard.tempWarningThresholdC;
      const nextHumWarn =
        typeof body.dashboard.humidityWarningThresholdPct === 'number'
          ? body.dashboard.humidityWarningThresholdPct
          : state.dashboard.humidityWarningThresholdPct;
      const nextLowWater =
        typeof body.dashboard.lowWaterAlertThresholdPct === 'number'
          ? body.dashboard.lowWaterAlertThresholdPct
          : state.dashboard.lowWaterAlertThresholdPct;
      const nextTimeout =
        typeof body.dashboard.commandTimeoutSec === 'number'
          ? body.dashboard.commandTimeoutSec
          : state.dashboard.commandTimeoutSec;

      if (nextRefresh < 5 || nextRefresh > 3600) {
        res.status(400).json({ error: 'Auto Refresh Interval must be between 5 and 3600 seconds.' });
        return;
      }
      if (nextCap <= 0 || nextCap > 1000000) {
        res.status(400).json({ error: 'Tank Capacity must be positive.' });
        return;
      }
      if (nextLowWater < 0 || nextLowWater > 95) {
        res.status(400).json({ error: 'Low Water Alert Threshold must be between 0% and 95%.' });
        return;
      }
      if (nextTimeout < 15 || nextTimeout > 600) {
        res.status(400).json({ error: 'Command Timeout must be between 15 and 600 seconds.' });
        return;
      }

      state.dashboard = {
        autoRefreshIntervalSec: Math.round(nextRefresh),
        tankCapacityLiters: Number(nextCap.toFixed(1)),
        tempWarningThresholdC: Number(nextTempWarn.toFixed(1)),
        humidityWarningThresholdPct: Number(nextHumWarn.toFixed(1)),
        lowWaterAlertThresholdPct: Number(nextLowWater.toFixed(1)),
        commandTimeoutSec: Math.round(nextTimeout),
      };
    }

    pushActivityEvent(
      'SYSTEM',
      'INFO',
      'Configuration updated',
      `Mode: ${isMonitoringConfigured() ? 'Live ThingSpeak' : 'Demo Mode'} · Calibration ${state.sensor.fullDistanceCm}–${state.sensor.emptyDistanceCm} cm.`,
    );
    saveState(state);

    res.json({
      ok: true,
      mode: isMonitoringConfigured() ? 'live' : 'demo',
    });
  });

  // Protected Test ThingSpeak Connection
  app.post('/api/settings/test-connection', requireAuth, async (req, res) => {
    const body = (req.body ?? {}) as SettingsUpdateRequest['thingSpeak'];

    const monChannelId = (body?.channelId ?? state.thingSpeak.channelId).trim();
    const monReadKey = (body?.readApiKey?.trim() || state.thingSpeak.readApiKey).trim();
    const useSame = body?.useSameChannelForControl ?? state.thingSpeak.useSameChannelForControl;
    const ctrlChannelId = useSame
      ? monChannelId
      : (body?.controlChannelId ?? state.thingSpeak.controlChannelId).trim();
    const ctrlReadKey = useSame
      ? monReadKey
      : (body?.controlReadApiKey?.trim() || state.thingSpeak.controlReadApiKey).trim();

    if (!isValidChannelId(monChannelId) || !isValidChannelId(ctrlChannelId)) {
      res.status(400).json({ error: 'Channel IDs must contain digits only.' });
      return;
    }

    const result: TestConnectionResponse = {
      monitoring: {
        configured: Boolean(monChannelId),
        ok: false,
        channelName: null,
        lastEntryId: null,
        lastUpdatedAt: null,
        latencyMs: null,
        message: 'Monitoring Channel ID is empty (Demo Mode active).',
      },
      control: {
        configured: Boolean(ctrlChannelId),
        ok: false,
        channelName: null,
        lastEntryId: null,
        lastUpdatedAt: null,
        latencyMs: null,
        message: 'Control Channel ID is not configured.',
      },
    };

    if (monChannelId) {
      const monTest = await fetchThingSpeakChannel(monChannelId, monReadKey, 1);
      result.monitoring = {
        configured: true,
        ok: monTest.ok,
        channelName: monTest.data?.channel?.name ?? null,
        lastEntryId: monTest.data?.channel?.last_entry_id ?? null,
        lastUpdatedAt: monTest.data?.channel?.updated_at ?? null,
        latencyMs: monTest.latencyMs,
        message: monTest.ok
          ? `Connected to "${monTest.data?.channel?.name ?? monChannelId}" (${monTest.latencyMs} ms).`
          : monTest.error ?? 'Connection failed.',
      };
    }

    if (ctrlChannelId) {
      const ctrlTest = await fetchThingSpeakChannel(ctrlChannelId, ctrlReadKey, 1);
      result.control = {
        configured: true,
        ok: ctrlTest.ok,
        channelName: ctrlTest.data?.channel?.name ?? null,
        lastEntryId: ctrlTest.data?.channel?.last_entry_id ?? null,
        lastUpdatedAt: ctrlTest.data?.channel?.updated_at ?? null,
        latencyMs: ctrlTest.latencyMs,
        message: ctrlTest.ok
          ? `Connected to "${ctrlTest.data?.channel?.name ?? ctrlChannelId}" (${ctrlTest.latencyMs} ms).`
          : ctrlTest.error ?? 'Connection failed.',
      };
    }

    res.json(result);
  });

  // Vite Dev Middleware or Static Production Serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Water Tank Monitoring Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup failure:', err);
  process.exit(1);
});
