import { AlertTriangle, CheckCircle2, Info, Waves } from 'lucide-react';
import {
  getTankLevelCategory,
} from '../../shared/types.ts';
import type { DashboardConfig, SensorConfig } from '../../shared/types.ts';

interface WaterTankVisualProps {
  waterLevel: number | null;
  distanceCm: number | null;
  sensorConfig: SensorConfig;
  dashboardConfig: DashboardConfig;
  compact?: boolean;
}

export function WaterTankVisual({
  waterLevel,
  distanceCm,
  sensorConfig,
  dashboardConfig,
  compact = false,
}: WaterTankVisualProps) {
  const level =
    waterLevel !== null && Number.isFinite(waterLevel)
      ? Math.max(0, Math.min(100, waterLevel))
      : 0;
  const hasData = waterLevel !== null && Number.isFinite(waterLevel);

  const status = getTankLevelCategory(waterLevel);
  const volumeLiters = hasData
    ? Math.round((level / 100) * dashboardConfig.tankCapacityLiters)
    : null;

  const toneStyles = {
    critical: 'text-rose-400 border-rose-500/30 bg-rose-950/40',
    warning: 'text-amber-400 border-amber-500/30 bg-amber-950/40',
    normal: 'text-cyan-300 border-cyan-500/30 bg-cyan-950/40',
    optimal: 'text-emerald-400 border-emerald-500/30 bg-emerald-950/40',
  }[status.tone];

  const StatusIcon =
    status.tone === 'critical'
      ? AlertTriangle
      : status.tone === 'warning'
        ? Info
        : status.tone === 'optimal'
          ? CheckCircle2
          : Waves;

  const tankHeightClass = compact ? 'h-[320px]' : 'h-[400px]';
  // Calculate ultrasonic gap height inside the visual tank header -> water surface
  const emptySpacePct = 100 - level;

  return (
    <div className="flex flex-col gap-5">
      {/* Header status strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            Tank Volumetric Level
          </h3>
          <p className="text-xs text-slate-400">
            HC-SR04 Ultrasonic · Range {sensorConfig.fullDistanceCm}–{sensorConfig.emptyDistanceCm} cm
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium tracking-wide ${toneStyles}`}
        >
          <StatusIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{status.label}</span>
        </div>
      </div>

      {/* Tank + Graduated Scale */}
      <div className="flex items-stretch justify-center gap-4 sm:gap-6">
        {/* Left Calibration Labels */}
        <div
          className={`hidden sm:flex flex-col justify-between py-6 text-right font-mono text-[11px] text-slate-400 select-none ${tankHeightClass}`}
        >
          <div>
            <span className="text-slate-200 font-semibold">100% FULL</span>
            <div className="text-slate-500">{sensorConfig.fullDistanceCm} cm</div>
          </div>
          <div>
            <span>80% HIGH</span>
          </div>
          <div>
            <span>50% MID</span>
          </div>
          <div>
            <span>20% LOW</span>
          </div>
          <div>
            <span className="text-rose-400 font-semibold">0% EMPTY</span>
            <div className="text-slate-500">{sensorConfig.emptyDistanceCm} cm</div>
          </div>
        </div>

        {/* Main Industrial Tank Vessel */}
        <div className="relative flex-1 max-w-[260px]">
          {/* Ultrasonic Sensor Module on Top Lid */}
          <div className="mx-auto w-28 h-7 rounded-t-lg bg-slate-800 border border-b-0 border-slate-600/80 flex items-center justify-center gap-2 shadow-inner">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-950 border border-cyan-500/60" />
            <span className="text-[10px] font-mono font-semibold text-cyan-300 tracking-wider">
              HC-SR04
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-slate-950 border border-cyan-500/60" />
          </div>

          {/* Tank Body */}
          <div
            className={`relative w-full ${tankHeightClass} rounded-xl border-2 border-slate-700/90 bg-[#070E1C] overflow-hidden shadow-[inset_0_0_32px_rgba(2,132,199,0.08)]`}
          >
            {/* Internal Horizontal Calibration Grid Lines */}
            <div className="absolute inset-0 pointer-events-none z-10 flex flex-col justify-between py-4 px-2">
              {[100, 80, 60, 40, 20, 0].map((mark) => (
                <div key={mark} className="flex items-center justify-between">
                  <div className="w-2.5 h-px bg-slate-600/70" />
                  <div className="flex-1 mx-1.5 border-b border-dashed border-slate-800/70" />
                  <div className="w-2.5 h-px bg-slate-600/70" />
                </div>
              ))}
            </div>

            {/* Ultrasonic Measurement Ray from top to water surface */}
            {hasData && (
              <div
                className="absolute top-0 left-1/2 -translate-x-1/2 w-px border-l border-dashed border-cyan-400/60 z-10 transition-all duration-700 ease-out pointer-events-none"
                style={{ height: `${Math.max(4, emptySpacePct)}%` }}
              >
                <div className="absolute bottom-0 -left-[3px] w-1.5 h-1.5 rounded-full bg-cyan-300" />
              </div>
            )}

            {/* Animated Blue Water Column */}
            <div
              className="absolute bottom-0 left-0 right-0 transition-all duration-700 ease-out"
              style={{ height: hasData ? `${level}%` : '0%' }}
            >
              {/* Dual Layered SVG Waves on Water Surface */}
              {hasData && level > 1 && (
                <div className="absolute -top-4 left-0 right-0 h-5 overflow-hidden pointer-events-none">
                  <svg
                    viewBox="0 0 400 24"
                    preserveAspectRatio="none"
                    className="w-[200%] h-full animate-wave-slow opacity-75"
                  >
                    <path
                      d="M0,12 C50,2 100,22 150,12 C200,2 250,22 300,12 C350,2 400,22 400,12 L400,24 L0,24 Z"
                      fill="#38BDF8"
                    />
                  </svg>
                  <svg
                    viewBox="0 0 400 24"
                    preserveAspectRatio="none"
                    className="w-[200%] h-full -mt-5 animate-wave-fast"
                  >
                    <path
                      d="M0,14 C50,24 100,4 150,14 C200,24 250,4 300,14 C350,24 400,4 400,14 L400,24 L0,24 Z"
                      fill="#0284C7"
                    />
                  </svg>
                </div>
              )}

              {/* Water Body Gradient */}
              <div className="w-full h-full bg-gradient-to-b from-sky-500/90 via-blue-600/90 to-blue-900/95 relative overflow-hidden">
                {/* Subtle Rising Micro-Bubbles */}
                {hasData && level > 15 && (
                  <>
                    <span
                      className="absolute bottom-2 left-[22%] w-1.5 h-1.5 rounded-full bg-sky-200/40 animate-bubble"
                      style={{ animationDelay: '0s' }}
                    />
                    <span
                      className="absolute bottom-3 left-[58%] w-2 h-2 rounded-full bg-cyan-200/30 animate-bubble"
                      style={{ animationDelay: '1.8s' }}
                    />
                    <span
                      className="absolute bottom-1 left-[78%] w-1 h-1 rounded-full bg-sky-100/40 animate-bubble"
                      style={{ animationDelay: '3.2s' }}
                    />
                  </>
                )}
              </div>
            </div>

            {/* Center Telemetry Overlay */}
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-4 text-center pointer-events-none">
              <div className="px-4 py-3 rounded-xl bg-slate-950/70 backdrop-blur-md border border-slate-700/60 shadow-lg">
                <div className="text-[11px] font-medium text-slate-300 tracking-wide">
                  Water Volume
                </div>
                <div className="mt-0.5 text-4xl font-mono font-bold text-white tracking-tight">
                  {hasData ? `${level.toFixed(1)}` : '—'}
                  <span className="text-lg font-medium text-cyan-300 ml-0.5">%</span>
                </div>
                <div className="mt-1.5 flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
                  <span>
                    {volumeLiters !== null
                      ? `${volumeLiters.toLocaleString()} / ${dashboardConfig.tankCapacityLiters.toLocaleString()} L`
                      : 'No volume data'}
                  </span>
                </div>
              </div>
            </div>

            {/* Low-water alert dashed threshold line */}
            <div
              className="absolute left-0 right-0 border-t border-rose-400/50 z-10 pointer-events-none"
              style={{ bottom: `${dashboardConfig.lowWaterAlertThresholdPct}%` }}
              title={`Low Water Alert Threshold (${dashboardConfig.lowWaterAlertThresholdPct}%)`}
            />
          </div>

          {/* Base Pedestal */}
          <div className="mx-3 h-2.5 rounded-b-md bg-slate-800 border border-t-0 border-slate-700" />
        </div>
      </div>

      {/* Bottom Precision Readout Strip */}
      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800/80 text-center">
        <div>
          <div className="text-[11px] text-slate-400">Sensor Gap</div>
          <div className="mt-0.5 text-sm font-mono font-semibold text-slate-100">
            {distanceCm !== null ? `${distanceCm.toFixed(1)} cm` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Capacity</div>
          <div className="mt-0.5 text-sm font-mono font-semibold text-slate-100">
            {volumeLiters !== null ? `${volumeLiters.toLocaleString()} L` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Alert Floor</div>
          <div className="mt-0.5 text-sm font-mono font-semibold text-amber-300">
            {dashboardConfig.lowWaterAlertThresholdPct}%
          </div>
        </div>
      </div>
    </div>
  );
}
