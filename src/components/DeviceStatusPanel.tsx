import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  Cpu,
  Terminal,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { CommandStatus, DeviceHealthStatus } from '../../shared/types.ts';
import { formatRelativeAge, formatTimestampFull } from '../utils/telemetry.ts';

interface DeviceStatusPanelProps {
  deviceStatus: DeviceHealthStatus;
  onNavigateControl?: () => void;
}

function getCommandStatusTone(status: CommandStatus): {
  text: string;
  label: string;
} {
  switch (status) {
    case 'EXECUTED':
      return { text: 'text-emerald-400', label: 'EXECUTED (ACK CONFIRMED)' };
    case 'RECEIVED':
      return { text: 'text-cyan-300', label: 'RECEIVED BY ESP32' };
    case 'PENDING':
      return { text: 'text-amber-400', label: 'PENDING ESP32 POLL' };
    case 'TIMEOUT':
      return { text: 'text-amber-400', label: 'TIMEOUT (NO ACK)' };
    case 'FAILED':
      return { text: 'text-rose-400', label: 'FAILED' };
  }
}

export function DeviceStatusPanel({
  deviceStatus,
  onNavigateControl,
}: DeviceStatusPanelProps) {
  const espState =
    deviceStatus.connectionState === 'ONLINE'
      ? {
          color: 'text-emerald-400',
          bg: 'bg-emerald-500/10 border-emerald-500/30',
          label: 'ONLINE',
          Icon: CheckCircle2,
        }
      : deviceStatus.connectionState === 'DELAYED'
        ? {
            color: 'text-amber-400',
            bg: 'bg-amber-500/10 border-amber-500/30',
            label: 'DELAYED',
            Icon: AlertTriangle,
          }
        : {
            color: 'text-rose-400',
            bg: 'bg-rose-500/10 border-rose-500/30',
            label: 'OFFLINE',
            Icon: XCircle,
          };

  const EspIcon = espState.Icon;
  const lastCmd = deviceStatus.lastCommand;
  const cmdTone = lastCmd ? getCommandStatusTone(lastCmd.status) : null;

  return (
    <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            Device & Link Telemetry
          </h3>
          <p className="text-xs text-slate-400">
            Online status derived strictly from latest telemetry timestamp
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${espState.bg} ${espState.color}`}
        >
          <EspIcon className="w-3.5 h-3.5 shrink-0" />
          <span>ESP32 {espState.label}</span>
        </div>
      </div>

      {/* Connection & Controller Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* ESP32 Controller */}
        <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cpu className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs text-slate-400">ESP32 Node</div>
              <div className={`text-sm font-semibold ${espState.color}`}>
                {espState.label}
              </div>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-400 shrink-0">
            {formatRelativeAge(deviceStatus.dataAgeSeconds)}
          </span>
        </div>

        {/* WiFi Link */}
        <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {deviceStatus.wifiConnected ? (
              <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <div>
              <div className="text-xs text-slate-400">ESP32 WiFi</div>
              <div
                className={`text-sm font-semibold ${
                  deviceStatus.wifiConnected ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {deviceStatus.wifiConnected ? 'Connected' : 'Disconnected'}
              </div>
            </div>
          </div>
        </div>

        {/* ThingSpeak Cloud */}
        <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud
              className={`w-4 h-4 shrink-0 ${
                deviceStatus.thingSpeakConnected ? 'text-emerald-400' : 'text-rose-400'
              }`}
            />
            <div>
              <div className="text-xs text-slate-400">ThingSpeak API</div>
              <div
                className={`text-sm font-semibold ${
                  deviceStatus.thingSpeakConnected
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {deviceStatus.thingSpeakConnected ? 'Connected' : 'Disconnected'}
              </div>
            </div>
          </div>
        </div>

        {/* Operating Mode */}
        <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
            <div>
              <div className="text-xs text-slate-400">Controller State</div>
              <div className="text-sm font-semibold text-slate-100">
                <span
                  className={
                    deviceStatus.systemEnabled ? 'text-emerald-400' : 'text-amber-400'
                  }
                >
                  {deviceStatus.systemEnabled ? 'Enabled' : 'Disabled'}
                </span>
                <span className="text-slate-500 mx-1.5">·</span>
                <span className="text-cyan-300">{deviceStatus.operatingMode}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Last Data Received */}
        <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80 flex items-center justify-between gap-3 sm:col-span-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs text-slate-400">Last Data Received</div>
              <div className="text-sm font-mono text-slate-100 truncate">
                {formatTimestampFull(deviceStatus.lastDataReceived)}
              </div>
            </div>
          </div>
          {deviceStatus.deviceResponse && (
            <span className="hidden md:inline-block text-xs font-mono text-slate-400 truncate max-w-[180px]">
              ACK: {deviceStatus.deviceResponse}
            </span>
          )}
        </div>
      </div>

      {/* Last Two-Way Command Summary */}
      <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
          {lastCmd && cmdTone ? (
            <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-slate-400">Last Command:</span>
              <span className="font-mono font-semibold text-slate-100">
                #{lastCmd.commandId} {lastCmd.label}
              </span>
              <span className="text-slate-600">·</span>
              <span className={`font-semibold ${cmdTone.text}`}>{cmdTone.label}</span>
            </div>
          ) : (
            <span className="text-xs text-slate-400">
              No remote commands dispatched in current session.
            </span>
          )}
        </div>

        {onNavigateControl && (
          <button
            type="button"
            onClick={onNavigateControl}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Device Control
          </button>
        )}
      </div>
    </div>
  );
}
