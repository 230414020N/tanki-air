import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Power,
  PowerOff,
  RotateCcw,
  Send,
  Sliders,
  XCircle,
} from 'lucide-react';
import { COMMAND_DEFINITIONS } from '../../shared/types.ts';
import type { CommandCode, CommandRecord, CommandStatus } from '../../shared/types.ts';
import { AuthGate } from '../components/AuthGate.tsx';
import { useIoT } from '../context/IoTContext.tsx';
import { formatTimestampFull } from '../utils/telemetry.ts';

const CONTROL_BUTTONS: Array<{
  code: Exclude<CommandCode, 0>;
  Icon: typeof Power;
  tone: string;
}> = [
  {
    code: 1,
    Icon: Power,
    tone: 'border-emerald-500/40 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-200',
  },
  {
    code: 2,
    Icon: PowerOff,
    tone: 'border-amber-500/40 bg-amber-950/30 hover:bg-amber-900/40 text-amber-200',
  },
  {
    code: 4,
    Icon: Cpu,
    tone: 'border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-900/40 text-cyan-200',
  },
  {
    code: 5,
    Icon: Sliders,
    tone: 'border-indigo-500/40 bg-indigo-950/30 hover:bg-indigo-900/40 text-indigo-200',
  },
  {
    code: 3,
    Icon: RotateCcw,
    tone: 'border-rose-500/40 bg-rose-950/30 hover:bg-rose-900/40 text-rose-200',
  },
];

function StatusBadge({ status }: { status: CommandStatus }) {
  const styles: Record<CommandStatus, string> = {
    PENDING: 'text-amber-300 border-amber-500/30 bg-amber-950/40',
    RECEIVED: 'text-cyan-300 border-cyan-500/30 bg-cyan-950/40',
    EXECUTED: 'text-emerald-300 border-emerald-500/30 bg-emerald-950/40',
    FAILED: 'text-rose-300 border-rose-500/30 bg-rose-950/40',
    TIMEOUT: 'text-amber-400 border-amber-500/40 bg-amber-950/50',
  };

  const Icon =
    status === 'EXECUTED'
      ? CheckCircle2
      : status === 'FAILED'
        ? XCircle
        : status === 'TIMEOUT'
          ? AlertTriangle
          : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${styles[status]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
}

function HandshakeTracker({ command }: { command: CommandRecord }) {
  const step1Done = command.apiAccepted;
  const step2Done = command.status === 'RECEIVED' || command.status === 'EXECUTED';
  const step3Done = command.status === 'EXECUTED';
  const isFailed = command.status === 'FAILED' || command.status === 'TIMEOUT';

  return (
    <div className="rounded-xl bg-[#070D19] border border-slate-800 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-slate-400 font-mono">
            Command #{command.commandId} · Code {command.commandCode} ({command.source})
          </div>
          <h3 className="text-base font-semibold text-white mt-0.5">
            {command.label} — Two-Way Verification
          </h3>
        </div>
        <StatusBadge status={command.status} />
      </div>

      {/* Three Distinct Verification Stages */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div
          className={`p-3.5 rounded-lg border ${
            step1Done
              ? 'border-emerald-500/30 bg-emerald-950/20'
              : 'border-rose-500/30 bg-rose-950/20'
          }`}
        >
          <div className="text-xs font-semibold text-slate-200">
            1. ThingSpeak API Write
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {step1Done
              ? `API accepted command${command.thingSpeakEntryId ? ` (Entry #${command.thingSpeakEntryId})` : ''}. Not yet executed on hardware.`
              : 'API rejected command write.'}
          </div>
        </div>

        <div
          className={`p-3.5 rounded-lg border ${
            step2Done
              ? 'border-cyan-500/30 bg-cyan-950/20'
              : isFailed
                ? 'border-slate-800 bg-[#060B16]'
                : 'border-amber-500/30 bg-amber-950/20'
          }`}
        >
          <div className="text-xs font-semibold text-slate-200">
            2. ESP32 Poll & Receipt
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {step2Done
              ? 'ESP32 read command ID from Control Channel.'
              : isFailed
                ? 'ESP32 did not acknowledge receipt.'
                : 'Waiting for ESP32 polling cycle...'}
          </div>
        </div>

        <div
          className={`p-3.5 rounded-lg border ${
            step3Done
              ? 'border-emerald-500/30 bg-emerald-950/20'
              : isFailed
                ? 'border-rose-500/30 bg-rose-950/20'
                : 'border-slate-800 bg-[#060B16]'
          }`}
        >
          <div className="text-xs font-semibold text-slate-200">
            3. Hardware Execution ACK
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {step3Done
              ? `Confirmed: ${command.deviceResponse ?? 'OK'}`
              : isFailed
                ? command.executionResult ?? 'Command failed or timed out.'
                : 'Awaiting execution confirmation...'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-2 border-t border-slate-800/80 font-mono">
        <span>Sent: {formatTimestampFull(command.createdAt)}</span>
        <span>ACK: {formatTimestampFull(command.ackAt)}</span>
      </div>
    </div>
  );
}

export function DeviceControlPage() {
  const { telemetry, publicConfig, dispatchCommand } = useIoT();
  const [confirmCode, setConfirmCode] = useState<Exclude<CommandCode, 0> | null>(null);
  const [sending, setSending] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  const commands = telemetry?.commands ?? [];
  const latestCommand = commands[0] ?? null;
  const deviceStatus = telemetry?.deviceStatus;

  const handleConfirmSend = async () => {
    if (!confirmCode) return;
    setSending(true);
    setDispatchError(null);
    try {
      await dispatchCommand(confirmCode);
      setConfirmCode(null);
    } catch (err) {
      setDispatchError(
        err instanceof Error ? err.message : 'Failed to dispatch command.',
      );
      setConfirmCode(null);
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthGate areaLabel="Device Control">
      <div className="space-y-6">
        {/* Live Mode Control Channel Warning */}
        {publicConfig.mode === 'live' && !publicConfig.controlConfigured && (
          <div className="rounded-xl bg-amber-950/40 border border-amber-500/40 p-4 flex items-start gap-3 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong>Control Channel Required:</strong> You are in Live ThingSpeak mode, but no Control Channel ID is configured yet. Add your Control Channel ID and Control Write API Key in Settings before dispatching commands.
            </div>
          </div>
        )}

        {/* Current ESP32 Controller State */}
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              ESP32 Remote Command Deck
            </h2>
            <p className="text-xs text-slate-400">
              Commands are assigned a unique sequence ID and verified via ThingSpeak ACK fields
            </p>
          </div>
          {deviceStatus && (
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
              <div>
                <span className="text-slate-400">System: </span>
                <span
                  className={
                    deviceStatus.systemEnabled
                      ? 'text-emerald-400 font-semibold'
                      : 'text-amber-400 font-semibold'
                  }
                >
                  {deviceStatus.systemEnabled ? 'ENABLED' : 'DISABLED'}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Mode: </span>
                <span className="text-cyan-300 font-semibold">
                  {deviceStatus.operatingMode}
                </span>
              </div>
              <div>
                <span className="text-slate-400">ESP32: </span>
                <span
                  className={
                    deviceStatus.esp32Online
                      ? 'text-emerald-400 font-semibold'
                      : 'text-rose-400 font-semibold'
                  }
                >
                  {deviceStatus.connectionState}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 5 Command Action Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {CONTROL_BUTTONS.map(({ code, Icon, tone }) => {
            const def = COMMAND_DEFINITIONS[code];
            return (
              <button
                key={code}
                type="button"
                disabled={sending}
                onClick={() => {
                  setDispatchError(null);
                  setConfirmCode(code);
                }}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-3 disabled:opacity-50 ${tone}`}
              >
                <div className="flex items-center justify-between">
                  <Icon className="w-5 h-5" />
                  <span className="font-mono text-[11px] opacity-75">
                    CMD {code}
                  </span>
                </div>
                <div>
                  <div className="text-sm font-semibold">{def.label}</div>
                  <div className="text-[11px] opacity-80 mt-1 line-clamp-2">
                    {def.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Inline Confirmation Dialog */}
        {confirmCode && (
          <div className="rounded-xl bg-[#070D19] border border-cyan-500/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">
                Confirm Command: {COMMAND_DEFINITIONS[confirmCode].label} (Code {confirmCode})
              </div>
              <p className="text-xs text-slate-300">
                {COMMAND_DEFINITIONS[confirmCode].description}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmCode(null)}
                className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleConfirmSend()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? 'Sending...' : 'Confirm & Send'}</span>
              </button>
            </div>
          </div>
        )}

        {dispatchError && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 p-4 text-xs text-rose-200">
            {dispatchError}
          </div>
        )}

        {/* Active Two-Way Handshake Visualization */}
        {latestCommand && <HandshakeTracker command={latestCommand} />}

        {/* Command History Table */}
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/90 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">
                Two-Way Command History
              </h3>
              <p className="text-xs text-slate-400">
                Tracks API delivery separately from ESP32 execution acknowledgment
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">
              {commands.length} records
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#070D19] text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Command ID</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">ThingSpeak API</th>
                  <th className="py-3 px-4">ESP32 Status</th>
                  <th className="py-3 px-4">Device Response</th>
                  <th className="py-3 px-4">Dispatched</th>
                  <th className="py-3 px-4">ACK Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {commands.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No commands sent yet. Select an action above to test two-way communication.
                    </td>
                  </tr>
                ) : (
                  commands.map((cmd) => (
                    <tr key={cmd.commandId} className="hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-200">
                        #{cmd.commandId}
                      </td>
                      <td className="py-3 px-4 text-slate-100 font-medium">
                        {cmd.label}
                        <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                          (Code {cmd.commandCode})
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {cmd.apiAccepted ? (
                          <span className="text-emerald-400">
                            Accepted{cmd.thingSpeakEntryId ? ` #${cmd.thingSpeakEntryId}` : ''}
                          </span>
                        ) : (
                          <span className="text-rose-400">Rejected</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={cmd.status} />
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300 max-w-[220px] truncate">
                        {cmd.deviceResponse ?? cmd.executionResult ?? '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                        {formatTimestampFull(cmd.createdAt)}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                        {formatTimestampFull(cmd.ackAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AuthGate>
  );
}
