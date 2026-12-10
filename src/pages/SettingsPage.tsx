import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  CheckCircle2,
  Code2,
  PlugZap,
  Save,
  Shield,
  XCircle,
} from 'lucide-react';
import type {
  SettingsPayload,
  TestConnectionResponse,
} from '../../shared/types.ts';
import { AuthGate } from '../components/AuthGate.tsx';
import { useIoT } from '../context/IoTContext.tsx';
import { api } from '../services/api.ts';

export function SettingsPage() {
  const { authToken, refreshAuthAndConfig, refreshNow } = useIoT();

  const [loaded, setLoaded] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(false);

  // ThingSpeak fields
  const [channelId, setChannelId] = useState('');
  const [readApiKey, setReadApiKey] = useState('');
  const [writeApiKey, setWriteApiKey] = useState('');
  const [useSameChannelForControl, setUseSameChannelForControl] = useState(false);
  const [controlChannelId, setControlChannelId] = useState('');
  const [controlReadApiKey, setControlReadApiKey] = useState('');
  const [controlWriteApiKey, setControlWriteApiKey] = useState('');

  // Sensor calibration
  const [emptyDistanceCm, setEmptyDistanceCm] = useState(35);
  const [fullDistanceCm, setFullDistanceCm] = useState(8);
  const [alphaFilter, setAlphaFilter] = useState(0.25);
  const [readingIntervalSec, setReadingIntervalSec] = useState(20);

  // Dashboard thresholds
  const [autoRefreshIntervalSec, setAutoRefreshIntervalSec] = useState(20);
  const [tankCapacityLiters, setTankCapacityLiters] = useState(1000);
  const [tempWarningThresholdC, setTempWarningThresholdC] = useState(38);
  const [humidityWarningThresholdPct, setHumidityWarningThresholdPct] = useState(85);
  const [lowWaterAlertThresholdPct, setLowWaterAlertThresholdPct] = useState(20);
  const [commandTimeoutSec, setCommandTimeoutSec] = useState(60);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [testResult, setTestResult] = useState<TestConnectionResponse | null>(null);
  const [showFirmwareGuide, setShowFirmwareGuide] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const data = await api.getSettings(authToken);
      setLoaded(data);
      setChannelId(data.thingSpeak.channelId);
      setUseSameChannelForControl(data.thingSpeak.useSameChannelForControl);
      setControlChannelId(data.thingSpeak.controlChannelId);
      setEmptyDistanceCm(data.sensor.emptyDistanceCm);
      setFullDistanceCm(data.sensor.fullDistanceCm);
      setAlphaFilter(data.sensor.alphaFilter);
      setReadingIntervalSec(data.sensor.readingIntervalSec);
      setAutoRefreshIntervalSec(data.dashboard.autoRefreshIntervalSec);
      setTankCapacityLiters(data.dashboard.tankCapacityLiters);
      setTempWarningThresholdC(data.dashboard.tempWarningThresholdC);
      setHumidityWarningThresholdPct(data.dashboard.humidityWarningThresholdPct);
      setLowWaterAlertThresholdPct(data.dashboard.lowWaterAlertThresholdPct);
      setCommandTimeoutSec(data.dashboard.commandTimeoutSec);
      setReadApiKey('');
      setWriteApiKey('');
      setControlReadApiKey('');
      setControlWriteApiKey('');
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await api.updateSettings(
        {
          thingSpeak: {
            channelId,
            readApiKey: readApiKey || undefined,
            writeApiKey: writeApiKey || undefined,
            controlChannelId,
            controlReadApiKey: controlReadApiKey || undefined,
            controlWriteApiKey: controlWriteApiKey || undefined,
            useSameChannelForControl,
          },
          sensor: {
            emptyDistanceCm,
            fullDistanceCm,
            alphaFilter,
            readingIntervalSec,
          },
          dashboard: {
            autoRefreshIntervalSec,
            tankCapacityLiters,
            tempWarningThresholdC,
            humidityWarningThresholdPct,
            lowWaterAlertThresholdPct,
            commandTimeoutSec,
          },
        },
        authToken,
      );
      await loadSettings();
      await refreshAuthAndConfig();
      await refreshNow();
      setSaveMessage({
        type: 'success',
        text: `Settings saved securely on server. Active mode: ${res.mode === 'live' ? 'Live ThingSpeak' : 'Demo Mode'}.`,
      });
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (!authToken) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testConnection(
        {
          channelId,
          readApiKey: readApiKey || undefined,
          controlChannelId,
          controlReadApiKey: controlReadApiKey || undefined,
          useSameChannelForControl,
        },
        authToken,
      );
      setTestResult(res);
    } catch (err) {
      setSaveMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleClearKey = async (
    keyField:
      | 'clearReadApiKey'
      | 'clearWriteApiKey'
      | 'clearControlReadApiKey'
      | 'clearControlWriteApiKey',
  ) => {
    if (!authToken) return;
    await api.updateSettings({ thingSpeak: { [keyField]: true } }, authToken);
    await loadSettings();
  };

  return (
    <AuthGate areaLabel="Settings">
      <form onSubmit={handleSave} className="space-y-6">
        {/* Security Notice */}
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              API keys are stored exclusively on the backend server. Leave key inputs blank to keep existing saved credentials.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowFirmwareGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <Code2 className="w-4 h-4" />
            <span>{showFirmwareGuide ? 'Hide ESP32 Reference' : 'View ESP32 Two-Way Reference'}</span>
          </button>
        </div>

        {showFirmwareGuide && (
          <div className="rounded-xl bg-[#070D19] border border-cyan-500/30 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-white">
              ThingSpeak Channel Field Mapping & ESP32 Two-Way Protocol
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-slate-300">
              <div className="p-3.5 rounded-lg bg-[#060B16] border border-slate-800 space-y-1 font-mono">
                <div className="text-cyan-300 font-semibold">Monitoring Channel (ESP32 → Web)</div>
                <div>Field 1: Temperature (°C) — DHT22 GPIO 4</div>
                <div>Field 2: Water Level (%) — HC-SR04 TRIG 5 / ECHO 18</div>
                <div>Field 3: Humidity (%) — DHT22 GPIO 4</div>
                <div>Field 4 (Optional): Distance (cm)</div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#060B16] border border-slate-800 space-y-1 font-mono">
                <div className="text-amber-300 font-semibold">Control Channel (Two-Way Handshake)</div>
                <div>Field 1 (Web → ESP32): Command Code (0..5)</div>
                <div>Field 2 (Web → ESP32): Command Sequence ID</div>
                <div>Field 3 (ESP32 → Web): ACK Command ID</div>
                <div>Field 4 (ESP32 → Web): ACK Status (1=RCV, 2=EXEC, 3=FAIL)</div>
                <div>Field 5 (ESP32 → Web): Device State (ENABLED_AUTO, etc.)</div>
                <div>Field 6 (ESP32 → Web): Device Response Message</div>
              </div>
            </div>
          </div>
        )}

        {loading && !loaded ? (
          <div className="h-64 rounded-xl bg-[#0B1221] border border-slate-800 animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: ThingSpeak Configuration */}
            <div className="lg:col-span-7 rounded-xl bg-[#0B1221] border border-slate-800/90 p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-white">
                  ThingSpeak REST API Integration
                </h2>
                <p className="text-xs text-slate-400">
                  Leave Monitoring Channel ID blank to stay in Demo Mode
                </p>
              </div>

              {/* Monitoring Channel */}
              <div className="space-y-4 pt-2">
                <h3 className="text-xs font-semibold text-cyan-300 tracking-wide">
                  Monitoring Channel (Sensor Telemetry)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Monitoring Channel ID
                    </label>
                    <input
                      type="text"
                      value={channelId}
                      onChange={(e) => setChannelId(e.target.value)}
                      placeholder="e.g. 2481920"
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs text-slate-300">Read API Key</label>
                      {loaded?.thingSpeak.hasReadApiKey && (
                        <span className="text-[11px] font-mono text-emerald-400">
                          Saved ({loaded.thingSpeak.readApiKeyMasked}) ·{' '}
                          <button
                            type="button"
                            onClick={() => void handleClearKey('clearReadApiKey')}
                            className="text-rose-400 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={readApiKey}
                      onChange={(e) => setReadApiKey(e.target.value)}
                      placeholder={
                        loaded?.thingSpeak.hasReadApiKey
                          ? 'Saved on server (enter to replace)'
                          : 'Enter Read API Key'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs text-slate-300">
                        Monitoring Write API Key (Optional)
                      </label>
                      {loaded?.thingSpeak.hasWriteApiKey && (
                        <span className="text-[11px] font-mono text-emerald-400">
                          Saved ({loaded.thingSpeak.writeApiKeyMasked}) ·{' '}
                          <button
                            type="button"
                            onClick={() => void handleClearKey('clearWriteApiKey')}
                            className="text-rose-400 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={writeApiKey}
                      onChange={(e) => setWriteApiKey(e.target.value)}
                      placeholder={
                        loaded?.thingSpeak.hasWriteApiKey
                          ? 'Saved on server (enter to replace)'
                          : 'Used only if sharing channel for control'
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              </div>

              {/* Control Channel */}
              <div className="space-y-4 pt-4 border-t border-slate-800/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-amber-300 tracking-wide">
                    Control Channel (Two-Way Commands & ACK)
                  </h3>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useSameChannelForControl}
                      onChange={(e) => setUseSameChannelForControl(e.target.checked)}
                      className="rounded border-slate-700 bg-[#060B16] text-cyan-500"
                    />
                    <span>Use same channel (not recommended)</span>
                  </label>
                </div>

                {!useSameChannelForControl && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1.5">
                        Control Channel ID
                      </label>
                      <input
                        type="text"
                        value={controlChannelId}
                        onChange={(e) => setControlChannelId(e.target.value)}
                        placeholder="e.g. 2481921"
                        className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs text-slate-300">Control Read API Key</label>
                        {loaded?.thingSpeak.hasControlReadApiKey && (
                          <span className="text-[11px] font-mono text-emerald-400">
                            Saved ({loaded.thingSpeak.controlReadApiKeyMasked}) ·{' '}
                            <button
                              type="button"
                              onClick={() => void handleClearKey('clearControlReadApiKey')}
                              className="text-rose-400 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </span>
                        )}
                      </div>
                      <input
                        type="password"
                        value={controlReadApiKey}
                        onChange={(e) => setControlReadApiKey(e.target.value)}
                        placeholder={
                          loaded?.thingSpeak.hasControlReadApiKey
                            ? 'Saved on server (enter to replace)'
                            : 'Enter Control Read Key'
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs text-slate-300">Control Write API Key</label>
                        {loaded?.thingSpeak.hasControlWriteApiKey && (
                          <span className="text-[11px] font-mono text-emerald-400">
                            Saved ({loaded.thingSpeak.controlWriteApiKeyMasked}) ·{' '}
                            <button
                              type="button"
                              onClick={() => void handleClearKey('clearControlWriteApiKey')}
                              className="text-rose-400 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </span>
                        )}
                      </div>
                      <input
                        type="password"
                        value={controlWriteApiKey}
                        onChange={(e) => setControlWriteApiKey(e.target.value)}
                        placeholder={
                          loaded?.thingSpeak.hasControlWriteApiKey
                            ? 'Saved on server (enter to replace)'
                            : 'Required for sending remote ESP32 commands'
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Test Connection Output */}
              {testResult && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {[
                    { title: 'Monitoring Channel', data: testResult.monitoring },
                    { title: 'Control Channel', data: testResult.control },
                  ].map((item) => (
                    <div
                      key={item.title}
                      className={`p-3 rounded-lg border text-xs ${
                        item.data.ok
                          ? 'border-emerald-500/30 bg-emerald-950/25 text-emerald-200'
                          : 'border-slate-700 bg-[#060B16] text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        {item.data.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        <span>{item.title}</span>
                      </div>
                      <div className="mt-1 opacity-90">{item.data.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: Sensor & Dashboard Thresholds */}
            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-6 space-y-4">
                <h2 className="text-base font-semibold text-white">
                  Sensor Calibration
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Empty Distance (cm)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={emptyDistanceCm}
                      onChange={(e) => setEmptyDistanceCm(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Full Distance (cm)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={fullDistanceCm}
                      onChange={(e) => setFullDistanceCm(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Filter Alpha (0.01–1.0)
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0.01"
                      max="1"
                      value={alphaFilter}
                      onChange={(e) => setAlphaFilter(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Reading Interval (s)
                    </label>
                    <input
                      type="number"
                      min="15"
                      max="3600"
                      value={readingIntervalSec}
                      onChange={(e) => setReadingIntervalSec(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-6 space-y-4">
                <h2 className="text-base font-semibold text-white">
                  Dashboard & Alert Thresholds
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Auto Refresh (s)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="3600"
                      value={autoRefreshIntervalSec}
                      onChange={(e) => setAutoRefreshIntervalSec(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Tank Capacity (L)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={tankCapacityLiters}
                      onChange={(e) => setTankCapacityLiters(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Temp Warning (°C)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={tempWarningThresholdC}
                      onChange={(e) => setTempWarningThresholdC(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Humidity Warning (%)
                    </label>
                    <input
                      type="number"
                      step="1"
                      value={humidityWarningThresholdPct}
                      onChange={(e) =>
                        setHumidityWarningThresholdPct(Number(e.target.value))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Low Water Alert (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="95"
                      value={lowWaterAlertThresholdPct}
                      onChange={(e) =>
                        setLowWaterAlertThresholdPct(Number(e.target.value))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      Command Timeout (s)
                    </label>
                    <input
                      type="number"
                      min="15"
                      max="600"
                      value={commandTimeoutSec}
                      onChange={(e) => setCommandTimeoutSec(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#060B16] border border-slate-700 text-sm font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {saveMessage && (
          <div
            className={`rounded-xl p-4 border text-xs ${
              saveMessage.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            }`}
          >
            {saveMessage.text}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            <PlugZap className="w-4 h-4 text-cyan-300" />
            <span>{testing ? 'Testing...' : 'Test Connection'}</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>
    </AuthGate>
  );
}
