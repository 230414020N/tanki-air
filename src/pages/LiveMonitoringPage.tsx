import { useMemo, useState } from 'react';
import { AlertCircle, Pause, Play, RefreshCw } from 'lucide-react';
import {
  Brush,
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
  filterReadingsByRange,
  formatTimestampFull,
  formatTimestampShort,
} from '../utils/telemetry.ts';
import type { TimeRangeKey } from '../utils/telemetry.ts';

interface ChartSpec {
  key: 'temperature' | 'humidity' | 'waterLevel' | 'distanceCm';
  title: string;
  unit: string;
  color: string;
  domain: [number | 'auto', number | 'auto'];
  subtitle: string;
}

const CHARTS: ChartSpec[] = [
  {
    key: 'waterLevel',
    title: 'Water Level Over Time',
    unit: '%',
    color: '#06B6D4',
    domain: [0, 100],
    subtitle: 'Field 2 · Calibrated ultrasonic percentage (0–100%)',
  },
  {
    key: 'distanceCm',
    title: 'Surface Distance Over Time',
    unit: 'cm',
    color: '#818CF8',
    domain: ['auto', 'auto'],
    subtitle: 'HC-SR04 gap between top sensor and water surface',
  },
  {
    key: 'temperature',
    title: 'Temperature Over Time',
    unit: '°C',
    color: '#F59E0B',
    domain: ['auto', 'auto'],
    subtitle: 'Field 1 · DHT22 ambient temperature',
  },
  {
    key: 'humidity',
    title: 'Humidity Over Time',
    unit: '%',
    color: '#38BDF8',
    domain: [0, 100],
    subtitle: 'Field 3 · DHT22 relative humidity',
  },
];

const RANGE_OPTIONS: Array<{ key: TimeRangeKey; label: string }> = [
  { key: '15m', label: '15m' },
  { key: '1h', label: '1h' },
  { key: '6h', label: '6h' },
  { key: '24h', label: '24h' },
  { key: 'all', label: 'All' },
];

export function LiveMonitoringPage() {
  const { telemetry, isRefreshing, refreshNow } = useIoT();
  const [range, setRange] = useState<TimeRangeKey>('all');
  const [sampleDepth, setSampleDepth] = useState<number>(120);
  const [zoomEnabled, setZoomEnabled] = useState(true);

  const filtered = useMemo(() => {
    return filterReadingsByRange(telemetry?.history ?? [], range);
  }, [telemetry?.history, range]);

  const chartData = useMemo(() => {
    return filtered.map((r) => ({
      ...r,
      timeLabel: formatTimestampShort(r.timestamp),
      fullTime: formatTimestampFull(r.timestamp),
    }));
  }, [filtered]);

  const isError = telemetry?.sourceStatus === 'CONNECTION_ERROR';
  const hasData = chartData.length > 0 && !isError;

  const handleSampleDepthChange = (depth: number) => {
    setSampleDepth(depth);
    void refreshNow(depth);
  };

  return (
    <div className="space-y-6">
      {/* Controls Toolbar */}
      <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-slate-400">Time Window</span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060B16] border border-slate-800">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRange(opt.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  range === opt.key
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Samples</span>
            <select
              value={sampleDepth}
              onChange={(e) => handleSampleDepthChange(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-[#060B16] border border-slate-700 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
            >
              <option value={60}>60</option>
              <option value={120}>120</option>
              <option value={300}>300</option>
              <option value={600}>600</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => setZoomEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              zoomEnabled
                ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                : 'border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            {zoomEnabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{zoomEnabled ? 'Zoom Slider On' : 'Zoom Slider Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => void refreshNow(sampleDepth)}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Reload Feed</span>
          </button>
        </div>
      </div>

      {/* Explicit Error or Empty State (Never fabricates fake sensor points) */}
      {!hasData ? (
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-12 text-center flex flex-col items-center justify-center gap-3">
          <AlertCircle className="w-10 h-10 text-rose-400" />
          <h2 className="text-lg font-semibold text-white">
            {isError ? 'CONNECTION ERROR' : 'NO DATA AVAILABLE'}
          </h2>
          <p className="text-sm text-slate-400 max-w-md">
            {telemetry?.errorMessage ??
              'No telemetry readings match the selected time window, or ThingSpeak has not received readings from your ESP32 yet.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {CHARTS.map((spec) => (
            <div
              key={spec.key}
              className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">{spec.title}</h3>
                  <p className="text-xs text-slate-400">{spec.subtitle}</p>
                </div>
                <div className="text-right font-mono">
                  <div className="text-lg font-bold text-white">
                    {chartData[chartData.length - 1]?.[spec.key] !== null &&
                    chartData[chartData.length - 1]?.[spec.key] !== undefined
                      ? Number(chartData[chartData.length - 1][spec.key]).toFixed(1)
                      : '—'}
                    <span className="text-xs text-slate-400 ml-1">{spec.unit}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {chartData[chartData.length - 1]?.timeLabel}
                  </div>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chartData}
                    margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="timeLabel"
                      stroke="#64748B"
                      fontSize={11}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      domain={spec.domain}
                      stroke="#64748B"
                      fontSize={11}
                      tickLine={false}
                      unit={spec.unit}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as {
                          fullTime: string;
                          entryId: number;
                        };
                        const val = payload[0].value;
                        return (
                          <div className="rounded-lg bg-[#060B16] border border-slate-700 px-3 py-2 text-xs shadow-xl">
                            <div className="text-slate-400 font-mono">{row.fullTime}</div>
                            <div className="mt-1 font-mono font-semibold text-white">
                              {val !== null && val !== undefined ? `${Number(val).toFixed(2)} ${spec.unit}` : '—'}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              Entry #{row.entryId}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey={spec.key}
                      stroke={spec.color}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, fill: spec.color }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                    {zoomEnabled && chartData.length > 8 && (
                      <Brush
                        dataKey="timeLabel"
                        height={22}
                        stroke="#334155"
                        fill="#060B16"
                        travellerWidth={8}
                      />
                    )}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
