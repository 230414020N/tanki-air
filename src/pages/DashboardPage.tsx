import { AlertCircle, ArrowRight } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DeviceStatusPanel } from '../components/DeviceStatusPanel.tsx';
import type { NavPageId } from '../components/LayoutShell.tsx';
import { SensorCardsGrid } from '../components/SensorCardsGrid.tsx';
import { WaterTankVisual } from '../components/WaterTankVisual.tsx';
import { useIoT } from '../context/IoTContext.tsx';
import { formatTimestampShort } from '../utils/telemetry.ts';

interface DashboardPageProps {
  onNavigate: (page: NavPageId) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { telemetry, publicConfig, isLoading } = useIoT();

  const latest = telemetry?.latest ?? null;
  const history = telemetry?.history ?? [];
  const chartData = history.slice(-36).map((r) => ({
    time: formatTimestampShort(r.timestamp),
    waterLevel: r.waterLevel,
    temperature: r.temperature,
    humidity: r.humidity,
  }));

  if (isLoading && !telemetry) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-36 rounded-xl bg-[#0B1221] border border-slate-800" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 h-[520px] rounded-xl bg-[#0B1221] border border-slate-800" />
          <div className="lg:col-span-7 h-[520px] rounded-xl bg-[#0B1221] border border-slate-800" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Row 1: Four Sensor Telemetry Cards */}
      <SensorCardsGrid
        latest={latest}
        history={history}
        dashboardConfig={publicConfig.dashboardConfig}
      />

      {/* Row 2: Main Water Tank Visual + Device Status & Mini Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-xl bg-[#0B1221] border border-slate-800/90 p-5 sm:p-6 flex flex-col justify-between">
          <WaterTankVisual
            waterLevel={latest?.waterLevel ?? null}
            distanceCm={latest?.distanceCm ?? null}
            sensorConfig={publicConfig.sensorConfig}
            dashboardConfig={publicConfig.dashboardConfig}
          />
        </div>

        <div className="lg:col-span-7 flex flex-col gap-6">
          {telemetry && (
            <DeviceStatusPanel
              deviceStatus={telemetry.deviceStatus}
              onNavigateControl={() => onNavigate('control')}
            />
          )}

          {/* Live Combined Preview Chart */}
          <div className="flex-1 rounded-xl bg-[#0B1221] border border-slate-800/90 p-5 flex flex-col justify-between min-h-[260px]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Recent Water Level & Temperature Trend
                </h3>
                <p className="text-xs text-slate-400">
                  {telemetry?.channelName ?? 'Telemetry stream'} · Last {chartData.length} readings
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('monitoring')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors cursor-pointer"
              >
                <span>Full Live Charts</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {chartData.length > 0 ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="time"
                      stroke="#64748B"
                      fontSize={11}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      yAxisId="pct"
                      domain={[0, 100]}
                      stroke="#06B6D4"
                      fontSize={11}
                      tickLine={false}
                      unit="%"
                    />
                    <YAxis
                      yAxisId="temp"
                      orientation="right"
                      domain={['auto', 'auto']}
                      stroke="#F59E0B"
                      fontSize={11}
                      tickLine={false}
                      unit="°C"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#060B16',
                        borderColor: '#1E293B',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="waterLevel"
                      name="Water Level (%)"
                      stroke="#06B6D4"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="temp"
                      type="monotone"
                      dataKey="temperature"
                      name="Temperature (°C)"
                      stroke="#F59E0B"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-52 flex flex-col items-center justify-center gap-2 text-center border border-dashed border-slate-800 rounded-lg">
                <AlertCircle className="w-6 h-6 text-slate-500" />
                <div className="text-sm font-medium text-slate-300">
                  {telemetry?.sourceStatus === 'CONNECTION_ERROR'
                    ? 'CONNECTION ERROR'
                    : 'NO DATA AVAILABLE'}
                </div>
                <p className="text-xs text-slate-500 max-w-sm">
                  {telemetry?.errorMessage ??
                    'Waiting for ESP32 sensor readings to arrive on ThingSpeak.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
