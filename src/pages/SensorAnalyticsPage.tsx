import { useMemo, useState } from 'react';
import { AlertTriangle, BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIoT } from '../context/IoTContext.tsx';
import {
  computeMetricSummary,
  filterReadingsByRange,
  formatTimestampShort,
} from '../utils/telemetry.ts';
import type { TimeRangeKey } from '../utils/telemetry.ts';

export function SensorAnalyticsPage() {
  const { telemetry, publicConfig } = useIoT();
  const [range, setRange] = useState<TimeRangeKey>('all');

  const filtered = useMemo(() => {
    return filterReadingsByRange(telemetry?.history ?? [], range);
  }, [telemetry?.history, range]);

  const stats = useMemo(() => {
    return [
      {
        label: 'Water Level',
        unit: '%',
        summary: computeMetricSummary(filtered, (r) => r.waterLevel),
      },
      {
        label: 'Surface Distance',
        unit: 'cm',
        summary: computeMetricSummary(filtered, (r) => r.distanceCm),
      },
      {
        label: 'Temperature',
        unit: '°C',
        summary: computeMetricSummary(filtered, (r) => r.temperature),
      },
      {
        label: 'Humidity',
        unit: '%',
        summary: computeMetricSummary(filtered, (r) => r.humidity),
      },
    ];
  }, [filtered]);

  const levelBuckets = useMemo(() => {
    const counts = {
      critical: 0,
      low: 0,
      normal: 0,
      high: 0,
    };
    for (const r of filtered) {
      if (r.waterLevel === null) continue;
      if (r.waterLevel <= 20) counts.critical += 1;
      else if (r.waterLevel <= 40) counts.low += 1;
      else if (r.waterLevel <= 80) counts.normal += 1;
      else counts.high += 1;
    }
    return [
      { band: '0-20% Critical', count: counts.critical },
      { band: '21-40% Low', count: counts.low },
      { band: '41-80% Normal', count: counts.normal },
      { band: '81-100% High', count: counts.high },
    ];
  }, [filtered]);

  const thresholdCounts = useMemo(() => {
    const { dashboardConfig } = publicConfig;
    let lowWater = 0;
    let highTemp = 0;
    let highHumidity = 0;
    for (const r of filtered) {
      if (r.waterLevel !== null && r.waterLevel <= dashboardConfig.lowWaterAlertThresholdPct) {
        lowWater += 1;
      }
      if (r.temperature !== null && r.temperature >= dashboardConfig.tempWarningThresholdC) {
        highTemp += 1;
      }
      if (r.humidity !== null && r.humidity >= dashboardConfig.humidityWarningThresholdPct) {
        highHumidity += 1;
      }
    }
    return { lowWater, highTemp, highHumidity };
  }, [filtered, publicConfig]);

  const chartSeries = useMemo(() => {
    return filtered.map((r) => ({
      time: formatTimestampShort(r.timestamp),
      temperature: r.temperature,
      humidity: r.humidity,
      waterLevel: r.waterLevel,
    }));
  }, [filtered]);

  return (
    <div className="space-y-6">
      {/* Range Controls */}
      <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-white">
            Statistical Telemetry Breakdown
          </h2>
          <p className="text-xs text-slate-400">
            Aggregated across {filtered.length} real samples in current window
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060B16] border border-slate-800">
          {(['15m', '1h', '6h', '24h', 'all'] as TimeRangeKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                range === key
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {key === 'all' ? 'All' : key}
            </button>
          ))}
        </div>
      </div>

      {/* Statistical Summary Table */}
      <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#070D19] text-xs font-medium text-slate-400">
                <th className="py-3 px-4">Parameter</th>
                <th className="py-3 px-4 text-right">Latest</th>
                <th className="py-3 px-4 text-right">Min</th>
                <th className="py-3 px-4 text-right">Average</th>
                <th className="py-3 px-4 text-right">Max</th>
                <th className="py-3 px-4 text-right">Std Dev</th>
                <th className="py-3 px-4 text-right">Samples</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {stats.map((row) => (
                <tr key={row.label} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-medium text-slate-200">{row.label}</td>
                  <td className="py-3 px-4 text-right font-mono text-white">
                    {row.summary.latest !== null ? `${row.summary.latest.toFixed(1)} ${row.unit}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-300">
                    {row.summary.min !== null ? `${row.summary.min.toFixed(1)} ${row.unit}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-cyan-300">
                    {row.summary.avg !== null ? `${row.summary.avg.toFixed(1)} ${row.unit}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-300">
                    {row.summary.max !== null ? `${row.summary.max.toFixed(1)} ${row.unit}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-400">
                    {row.summary.stdDev !== null ? `±${row.summary.stdDev.toFixed(2)}` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-400">
                    {row.summary.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Threshold Exceedance Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Low Water Events (&le; {publicConfig.dashboardConfig.lowWaterAlertThresholdPct}%)</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2 text-2xl font-mono font-bold text-white">
            {thresholdCounts.lowWater}
          </div>
        </div>
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>High Temp Events (&ge; {publicConfig.dashboardConfig.tempWarningThresholdC}°C)</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-mono font-bold text-white">
            {thresholdCounts.highTemp}
          </div>
        </div>
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>High Humidity Events (&ge; {publicConfig.dashboardConfig.humidityWarningThresholdPct}%)</span>
            <BarChart3 className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-mono font-bold text-white">
            {thresholdCounts.highHumidity}
          </div>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 rounded-xl bg-[#0B1221] border border-slate-800/90 p-5">
          <h3 className="text-base font-semibold text-white mb-1">
            Multi-Sensor Correlation
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Comparing Water Level (%), Humidity (%), and Temperature (°C)
          </p>
          <div className="h-72">
            {chartSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="time" stroke="#64748B" fontSize={11} minTickGap={24} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#060B16',
                      borderColor: '#1E293B',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="waterLevel"
                    name="Water Level (%)"
                    stroke="#06B6D4"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="humidity"
                    name="Humidity (%)"
                    stroke="#38BDF8"
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="temperature"
                    name="Temperature (°C)"
                    stroke="#F59E0B"
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                NO DATA AVAILABLE
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-5 rounded-xl bg-[#0B1221] border border-slate-800/90 p-5">
          <h3 className="text-base font-semibold text-white mb-1">
            Water Level Zone Distribution
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Sample counts across tank operating zones
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={levelBuckets} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="band" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#060B16',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Samples" fill="#0284C7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
