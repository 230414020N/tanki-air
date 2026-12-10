import type { SensorReading } from '../../shared/types.ts';

export interface MetricSummary {
  min: number | null;
  max: number | null;
  avg: number | null;
  stdDev: number | null;
  latest: number | null;
  delta: number | null;
  count: number;
}

export function formatTimestampShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatTimestampFull(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatRelativeAge(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'No signal';
  if (seconds < 5) return 'Just now';
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ${seconds % 60}s ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function computeMetricSummary(
  readings: SensorReading[],
  selector: (r: SensorReading) => number | null,
): MetricSummary {
  const values = readings
    .map(selector)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  if (values.length === 0) {
    return {
      min: null,
      max: null,
      avg: null,
      stdDev: null,
      latest: null,
      delta: null,
      count: 0,
    };
  }

  let min = values[0];
  let max = values[0];
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  const avg = sum / values.length;
  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - avg, 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);
  const latest = values[values.length - 1];
  const prev = values.length > 1 ? values[values.length - 2] : latest;
  const delta = latest - prev;

  return {
    min: Number(min.toFixed(2)),
    max: Number(max.toFixed(2)),
    avg: Number(avg.toFixed(2)),
    stdDev: Number(stdDev.toFixed(2)),
    latest: Number(latest.toFixed(2)),
    delta: Number(delta.toFixed(2)),
    count: values.length,
  };
}

export type TimeRangeKey = '15m' | '1h' | '6h' | '24h' | 'all';

export function filterReadingsByRange(
  readings: SensorReading[],
  range: TimeRangeKey,
): SensorReading[] {
  if (range === 'all' || readings.length === 0) return readings;
  const latestTs = Date.parse(readings[readings.length - 1].timestamp);
  const anchor = Number.isFinite(latestTs) ? latestTs : Date.now();
  const durationsMs: Record<Exclude<TimeRangeKey, 'all'>, number> = {
    '15m': 15 * 60 * 1000,
    '1h': 60 * 60 * 1000,
    '6h': 6 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
  };
  const cutoff = anchor - durationsMs[range];
  return readings.filter((r) => {
    const ts = Date.parse(r.timestamp);
    return Number.isFinite(ts) && ts >= cutoff;
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportReadingsToCsv(readings: SensorReading[], filenamePrefix = 'water-tank-telemetry'): void {
  const headers = [
    'Entry ID',
    'Timestamp (ISO)',
    'Temperature (°C)',
    'Water Level (%)',
    'Humidity (%)',
    'Distance (cm)',
  ];
  const rows = readings.map((r) => [
    escapeCsvCell(r.entryId),
    escapeCsvCell(r.timestamp),
    escapeCsvCell(r.temperature),
    escapeCsvCell(r.waterLevel),
    escapeCsvCell(r.humidity),
    escapeCsvCell(r.distanceCm),
  ]);

  const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  link.href = url;
  link.setAttribute('download', `${filenamePrefix}-${datePart}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
