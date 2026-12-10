import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Droplets,
  Thermometer,
  Waves,
} from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { getTankLevelCategory } from '../../shared/types.ts';
import type { DashboardConfig, SensorReading } from '../../shared/types.ts';

interface SensorCardsGridProps {
  latest: SensorReading | null;
  history: SensorReading[];
  dashboardConfig: DashboardConfig;
}

interface CardSpec {
  id: string;
  label: string;
  subtitle: string;
  value: string;
  unit: string;
  conditionLabel: string;
  conditionTone: 'normal' | 'warning' | 'critical' | 'optimal';
  strokeColor: string;
  fillId: string;
  Icon: typeof Thermometer;
  sparkData: Array<{ idx: number; val: number }>;
}

export function SensorCardsGrid({
  latest,
  history,
  dashboardConfig,
}: SensorCardsGridProps) {
  const recent = history.slice(-24);

  const tempVal = latest?.temperature ?? null;
  const tempWarn =
    tempVal !== null && tempVal >= dashboardConfig.tempWarningThresholdC;

  const humVal = latest?.humidity ?? null;
  const humWarn =
    humVal !== null && humVal >= dashboardConfig.humidityWarningThresholdPct;

  const levelVal = latest?.waterLevel ?? null;
  const levelStatus = getTankLevelCategory(levelVal);

  const distVal = latest?.distanceCm ?? null;

  const cards: CardSpec[] = [
    {
      id: 'temperature',
      label: 'Temperature',
      subtitle: 'DHT22 · GPIO 4',
      value: tempVal !== null ? tempVal.toFixed(1) : '—',
      unit: '°C',
      conditionLabel:
        tempVal === null
          ? 'No Data'
          : tempWarn
            ? `High (>= ${dashboardConfig.tempWarningThresholdC}°C)`
            : 'Nominal',
      conditionTone: tempVal === null ? 'critical' : tempWarn ? 'warning' : 'optimal',
      strokeColor: '#F59E0B',
      fillId: 'sparkTemp',
      Icon: Thermometer,
      sparkData: recent
        .filter((r) => r.temperature !== null)
        .map((r, idx) => ({ idx, val: r.temperature as number })),
    },
    {
      id: 'humidity',
      label: 'Humidity',
      subtitle: 'DHT22 · GPIO 4',
      value: humVal !== null ? humVal.toFixed(1) : '—',
      unit: '%',
      conditionLabel:
        humVal === null
          ? 'No Data'
          : humWarn
            ? `High (>= ${dashboardConfig.humidityWarningThresholdPct}%)`
            : 'Nominal',
      conditionTone: humVal === null ? 'critical' : humWarn ? 'warning' : 'normal',
      strokeColor: '#38BDF8',
      fillId: 'sparkHum',
      Icon: Droplets,
      sparkData: recent
        .filter((r) => r.humidity !== null)
        .map((r, idx) => ({ idx, val: r.humidity as number })),
    },
    {
      id: 'waterLevel',
      label: 'Water Level',
      subtitle: 'HC-SR04 · EMA α=0.25',
      value: levelVal !== null ? levelVal.toFixed(1) : '—',
      unit: '%',
      conditionLabel: levelStatus.label,
      conditionTone: levelStatus.tone,
      strokeColor: '#06B6D4',
      fillId: 'sparkLevel',
      Icon: Waves,
      sparkData: recent
        .filter((r) => r.waterLevel !== null)
        .map((r, idx) => ({ idx, val: r.waterLevel as number })),
    },
    {
      id: 'distance',
      label: 'Surface Distance',
      subtitle: 'HC-SR04 · TRIG 5 / ECHO 18',
      value: distVal !== null ? distVal.toFixed(1) : '—',
      unit: 'cm',
      conditionLabel:
        distVal === null
          ? 'No Data'
          : distVal >= 30
            ? 'Near Empty'
            : distVal <= 10
              ? 'Near Full'
              : 'In Range',
      conditionTone:
        distVal === null
          ? 'critical'
          : distVal >= 30
            ? 'warning'
            : 'normal',
      strokeColor: '#818CF8',
      fillId: 'sparkDist',
      Icon: ArrowDownToLine,
      sparkData: recent
        .filter((r) => r.distanceCm !== null)
        .map((r, idx) => ({ idx, val: r.distanceCm as number })),
    },
  ];

  const toneText: Record<CardSpec['conditionTone'], string> = {
    optimal: 'text-emerald-400',
    normal: 'text-cyan-300',
    warning: 'text-amber-400',
    critical: 'text-rose-400',
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {cards.map((card) => {
        const Icon = card.Icon;
        const ConditionIcon =
          card.conditionTone === 'critical' || card.conditionTone === 'warning'
            ? AlertTriangle
            : CheckCircle2;

        return (
          <div
            key={card.id}
            className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-5 flex flex-col justify-between gap-4 hover:border-slate-700/90 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-200">{card.label}</div>
                <div className="text-xs text-slate-500 mt-0.5">{card.subtitle}</div>
              </div>
              <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-cyan-400 shrink-0">
                <Icon className="w-4 h-4" />
              </div>
            </div>

            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="text-3xl font-mono font-bold text-white tracking-tight">
                  {card.value}
                  <span className="text-xs font-medium text-slate-400 ml-1.5">
                    {card.unit}
                  </span>
                </div>
                <div
                  className={`mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium ${toneText[card.conditionTone]}`}
                >
                  <ConditionIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{card.conditionLabel}</span>
                </div>
              </div>

              <div className="w-24 h-12 shrink-0">
                {card.sparkData.length >= 2 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={card.sparkData}>
                      <defs>
                        <linearGradient id={card.fillId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={card.strokeColor} stopOpacity={0.35} />
                          <stop offset="95%" stopColor={card.strokeColor} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <Area
                        type="monotone"
                        dataKey="val"
                        stroke={card.strokeColor}
                        strokeWidth={1.75}
                        fillOpacity={1}
                        fill={`url(#${card.fillId})`}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-end text-[11px] font-mono text-slate-600">
                    No trend
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
