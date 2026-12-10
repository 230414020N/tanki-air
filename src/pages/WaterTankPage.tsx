import { Cpu, Gauge, Info, Waves } from 'lucide-react';
import { getTankLevelCategory } from '../../shared/types.ts';
import { WaterTankVisual } from '../components/WaterTankVisual.tsx';
import { useIoT } from '../context/IoTContext.tsx';
import { formatTimestampFull } from '../utils/telemetry.ts';

const CONDITION_BANDS = [
  {
    range: '0% – 20%',
    label: 'Critical / Empty',
    action: 'Low-water alarm active; pump refill required immediately.',
    tone: 'text-rose-400 border-rose-500/30 bg-rose-950/30',
    min: 0,
    max: 20,
  },
  {
    range: '21% – 40%',
    label: 'Low',
    action: 'Reserve capacity declining; schedule intake or auto-fill.',
    tone: 'text-amber-400 border-amber-500/30 bg-amber-950/30',
    min: 20.01,
    max: 40,
  },
  {
    range: '41% – 80%',
    label: 'Normal',
    action: 'Optimal operating buffer for continuous facility supply.',
    tone: 'text-cyan-300 border-cyan-500/30 bg-cyan-950/30',
    min: 40.01,
    max: 80,
  },
  {
    range: '81% – 100%',
    label: 'High / Full',
    action: 'Near maximum tank volume; intake cut-off prevents overflow.',
    tone: 'text-emerald-400 border-emerald-500/30 bg-emerald-950/30',
    min: 80.01,
    max: 100,
  },
];

export function WaterTankPage() {
  const { telemetry, publicConfig } = useIoT();
  const latest = telemetry?.latest ?? null;
  const { sensorConfig, dashboardConfig } = publicConfig;

  const waterLevel = latest?.waterLevel ?? null;
  const distanceCm = latest?.distanceCm ?? null;
  const volumeLiters =
    waterLevel !== null
      ? Math.round((waterLevel / 100) * dashboardConfig.tankCapacityLiters)
      : null;
  const ullageLiters =
    volumeLiters !== null
      ? Math.max(0, dashboardConfig.tankCapacityLiters - volumeLiters)
      : null;

  const category = getTankLevelCategory(waterLevel);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Full Tank Inspection */}
      <div className="lg:col-span-5 rounded-xl bg-[#0B1221] border border-slate-800/90 p-6">
        <WaterTankVisual
          waterLevel={waterLevel}
          distanceCm={distanceCm}
          sensorConfig={sensorConfig}
          dashboardConfig={dashboardConfig}
        />
      </div>

      {/* Right: Geometry, Calibration Formula, and Condition Matrix */}
      <div className="lg:col-span-7 space-y-6">
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Calibration & Volumetric Calculation
              </h2>
              <p className="text-xs text-slate-400">
                Real-time HC-SR04 distance conversion with EMA smoothing
              </p>
            </div>
            <Waves className="w-5 h-5 text-cyan-400" />
          </div>

          {/* Formula Readout */}
          <div className="p-4 rounded-lg bg-[#060B16] border border-slate-800 font-mono text-xs space-y-2">
            <div className="text-slate-400">
              Water Level (%) = ((EMPTY_DISTANCE - Distance) / (EMPTY_DISTANCE - FULL_DISTANCE)) × 100
            </div>
            <div className="text-cyan-300 font-semibold">
              {distanceCm !== null
                ? `((${sensorConfig.emptyDistanceCm} - ${distanceCm.toFixed(1)}) / (${sensorConfig.emptyDistanceCm} - ${sensorConfig.fullDistanceCm})) × 100 = ${waterLevel?.toFixed(1)}%`
                : 'Awaiting live distance measurement...'}
            </div>
          </div>

          {/* Quantitative Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80">
              <div className="text-xs text-slate-400">Current Volume</div>
              <div className="mt-1 text-lg font-mono font-bold text-white">
                {volumeLiters !== null ? `${volumeLiters.toLocaleString()} L` : '—'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80">
              <div className="text-xs text-slate-400">Remaining Headspace</div>
              <div className="mt-1 text-lg font-mono font-bold text-slate-200">
                {ullageLiters !== null ? `${ullageLiters.toLocaleString()} L` : '—'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80">
              <div className="text-xs text-slate-400">Total Capacity</div>
              <div className="mt-1 text-lg font-mono font-bold text-slate-200">
                {dashboardConfig.tankCapacityLiters.toLocaleString()} L
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80">
              <div className="text-xs text-slate-400">Empty Calibration</div>
              <div className="mt-1 text-base font-mono font-semibold text-slate-200">
                {sensorConfig.emptyDistanceCm} cm
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80">
              <div className="text-xs text-slate-400">Full Calibration</div>
              <div className="mt-1 text-base font-mono font-semibold text-slate-200">
                {sensorConfig.fullDistanceCm} cm
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#070D19] border border-slate-800/80">
              <div className="text-xs text-slate-400">EMA Alpha Filter</div>
              <div className="mt-1 text-base font-mono font-semibold text-cyan-300">
                α = {sensorConfig.alphaFilter}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-2 border-t border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-slate-500" />
              <span>ESP32 Pins: HC-SR04 TRIG GPIO 5 / ECHO GPIO 18 · DHT22 GPIO 4</span>
            </span>
            <span className="font-mono">
              Updated {formatTimestampFull(latest?.timestamp)}
            </span>
          </div>
        </div>

        {/* Operating Zone Matrix */}
        <div className="rounded-xl bg-[#0B1221] border border-slate-800/90 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">
                Operating Condition Thresholds
              </h3>
              <p className="text-xs text-slate-400">
                Active state: <span className="text-cyan-300 font-semibold">{category.label}</span>
              </p>
            </div>
            <Gauge className="w-5 h-5 text-slate-400" />
          </div>

          <div className="space-y-2.5">
            {CONDITION_BANDS.map((band) => {
              const isCurrent =
                waterLevel !== null &&
                waterLevel >= band.min &&
                waterLevel <= band.max;
              return (
                <div
                  key={band.label}
                  className={`p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    isCurrent
                      ? band.tone
                      : 'bg-[#070D19] border-slate-800/80 text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-semibold w-20">
                      {band.range}
                    </span>
                    <span className="text-sm font-semibold">{band.label}</span>
                  </div>
                  <div className="text-xs flex items-center gap-1.5">
                    {isCurrent && <Info className="w-3.5 h-3.5 shrink-0" />}
                    <span>{band.action}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
