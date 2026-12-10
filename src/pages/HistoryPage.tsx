import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIoT } from '../context/IoTContext.tsx';
import {
  exportReadingsToCsv,
  formatTimestampFull,
  formatTimestampShort,
} from '../utils/telemetry.ts';

type HistoryTab = 'sensors' | 'commands' | 'activity';
type ParamFilter = 'all' | 'temperature' | 'humidity' | 'waterLevel' | 'distance';

export function HistoryPage() {
  const { telemetry, activityEvents } = useIoT();
  const [tab, setTab] = useState<HistoryTab>('sensors');
  const [paramFilter, setParamFilter] = useState<ParamFilter>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredReadings = useMemo(() => {
    const list = telemetry?.history ?? [];
    const fromMs = dateFrom ? Date.parse(dateFrom) : null;
    const toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999`) : null;

    return [...list]
      .reverse()
      .filter((r) => {
        const ts = Date.parse(r.timestamp);
        if (fromMs !== null && Number.isFinite(fromMs) && ts < fromMs) return false;
        if (toMs !== null && Number.isFinite(toMs) && ts > toMs) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const match =
            String(r.entryId).includes(q) ||
            r.timestamp.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      });
  }, [telemetry?.history, dateFrom, dateTo, searchQuery]);

  const chartData = useMemo(() => {
    return [...filteredReadings]
      .reverse()
      .map((r) => ({
        time: formatTimestampShort(r.timestamp),
        temperature: r.temperature,
        humidity: r.humidity,
        waterLevel: r.waterLevel,
        distanceCm: r.distanceCm,
      }));
  }, [filteredReadings]);

  const commands = telemetry?.commands ?? [];

  const filteredCommands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return commands.filter((c) => {
      if (!q) return true;
      return (
        String(c.commandId).includes(q) ||
        c.label.toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q) ||
        (c.deviceResponse ?? '').toLowerCase().includes(q)
      );
    });
  }, [commands, searchQuery]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activityEvents.filter((ev) => {
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.detail.toLowerCase().includes(q) ||
        ev.type.toLowerCase().includes(q)
      );
    });
  }, [activityEvents, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Filter & Export Bar */}
      <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060B16] border border-slate-800">
          {(
            [
              { id: 'sensors', label: 'Sensor Data' },
              { id: 'commands', label: 'Command History' },
              { id: 'activity', label: 'Device Activity' },
            ] as Array<{ id: HistoryTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, response..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#060B16] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-44"
            />
          </div>

          {tab === 'sensors' && (
            <>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Filter from date"
                className="px-2.5 py-1.5 rounded-lg bg-[#060B16] border border-slate-700 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Filter to date"
                className="px-2.5 py-1.5 rounded-lg bg-[#060B16] border border-slate-700 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
              />
              <select
                value={paramFilter}
                onChange={(e) => setParamFilter(e.target.value as ParamFilter)}
                aria-label="Parameter filter"
                className="px-2.5 py-1.5 rounded-lg bg-[#060B16] border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                <option value="all">All Parameters</option>
                <option value="waterLevel">Water Level (%)</option>
                <option value="temperature">Temperature (°C)</option>
                <option value="humidity">Humidity (%)</option>
                <option value="distance">Distance (cm)</option>
              </select>
            </>
          )}

          <button
            type="button"
            disabled={filteredReadings.length === 0}
            onClick={() => exportReadingsToCsv([...filteredReadings].reverse())}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Historical Chart Preview when viewing Sensor Data */}
      {tab === 'sensors' && chartData.length > 0 && (
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">
            Historical Telemetry Curve ({chartData.length} entries)
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="time" stroke="#64748B" fontSize={11} minTickGap={28} />
                <YAxis stroke="#64748B" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#060B16',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                {(paramFilter === 'all' || paramFilter === 'waterLevel') && (
                  <Line
                    type="monotone"
                    dataKey="waterLevel"
                    name="Water Level (%)"
                    stroke="#06B6D4"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                )}
                {(paramFilter === 'all' || paramFilter === 'temperature') && (
                  <Line
                    type="monotone"
                    dataKey="temperature"
                    name="Temperature (°C)"
                    stroke="#F59E0B"
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={false}
                  />
                )}
                {(paramFilter === 'all' || paramFilter === 'humidity') && (
                  <Line
                    type="monotone"
                    dataKey="humidity"
                    name="Humidity (%)"
                    stroke="#38BDF8"
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={false}
                  />
                )}
                {(paramFilter === 'all' || paramFilter === 'distance') && (
                  <Line
                    type="monotone"
                    dataKey="distanceCm"
                    name="Distance (cm)"
                    stroke="#818CF8"
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Data Tables */}
      <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 overflow-hidden">
        <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
          {tab === 'sensors' && (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#070D19] z-10">
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Entry ID</th>
                  <th className="py-3 px-4">Timestamp</th>
                  {(paramFilter === 'all' || paramFilter === 'temperature') && (
                    <th className="py-3 px-4 text-right">Temperature (°C)</th>
                  )}
                  {(paramFilter === 'all' || paramFilter === 'waterLevel') && (
                    <th className="py-3 px-4 text-right">Water Level (%)</th>
                  )}
                  {(paramFilter === 'all' || paramFilter === 'humidity') && (
                    <th className="py-3 px-4 text-right">Humidity (%)</th>
                  )}
                  {(paramFilter === 'all' || paramFilter === 'distance') && (
                    <th className="py-3 px-4 text-right">Distance (cm)</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs font-mono">
                {filteredReadings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500 font-sans">
                      NO DATA AVAILABLE for the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredReadings.map((r) => (
                    <tr key={`${r.entryId}-${r.timestamp}`} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 text-slate-400">#{r.entryId}</td>
                      <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                        {formatTimestampFull(r.timestamp)}
                      </td>
                      {(paramFilter === 'all' || paramFilter === 'temperature') && (
                        <td className="py-2.5 px-4 text-right text-amber-300">
                          {r.temperature !== null ? r.temperature.toFixed(1) : '—'}
                        </td>
                      )}
                      {(paramFilter === 'all' || paramFilter === 'waterLevel') && (
                        <td className="py-2.5 px-4 text-right text-cyan-300 font-semibold">
                          {r.waterLevel !== null ? r.waterLevel.toFixed(1) : '—'}
                        </td>
                      )}
                      {(paramFilter === 'all' || paramFilter === 'humidity') && (
                        <td className="py-2.5 px-4 text-right text-sky-300">
                          {r.humidity !== null ? r.humidity.toFixed(1) : '—'}
                        </td>
                      )}
                      {(paramFilter === 'all' || paramFilter === 'distance') && (
                        <td className="py-2.5 px-4 text-right text-indigo-300">
                          {r.distanceCm !== null ? r.distanceCm.toFixed(1) : '—'}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'commands' && (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#070D19] z-10">
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Command ID</th>
                  <th className="py-3 px-4">Command</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Device Response</th>
                  <th className="py-3 px-4">Created</th>
                  <th className="py-3 px-4">ACK Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {filteredCommands.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No command history recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredCommands.map((cmd) => (
                    <tr key={cmd.commandId} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-mono text-slate-200">
                        #{cmd.commandId}
                      </td>
                      <td className="py-2.5 px-4 text-slate-100 font-medium">
                        {cmd.label}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-cyan-300">
                        {cmd.status}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-300">
                        {cmd.deviceResponse ?? cmd.executionResult ?? '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-400">
                        {formatTimestampFull(cmd.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-400">
                        {formatTimestampFull(cmd.ackAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'activity' && (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#070D19] z-10">
                <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      No device activity events logged yet.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                        {formatTimestampFull(ev.timestamp)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-cyan-300">
                        {ev.type}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-100">
                        {ev.title}
                      </td>
                      <td className="py-2.5 px-4 text-slate-400">{ev.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
