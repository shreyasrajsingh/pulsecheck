import type { LatencyStats, ProbeResult } from "./types.ts";

/**
 * Computes a percentile using linear interpolation between sorted samples.
 */
export function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  if (p <= 0) return sortedValues[0];
  if (p >= 100) return sortedValues[sortedValues.length - 1];

  const rank = (p / 100) * (sortedValues.length - 1);
  const lowerIndex = Math.floor(rank);
  const upperIndex = Math.ceil(rank);
  const weight = rank - lowerIndex;

  if (lowerIndex === upperIndex) {
    return roundMs(sortedValues[lowerIndex]);
  }
  const interpolated =
    sortedValues[lowerIndex] * (1 - weight) + sortedValues[upperIndex] * weight;
  return roundMs(interpolated);
}

export function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

export function summarizeLatencies(
  results: ProbeResult[],
  totalDurationMs: number
): LatencyStats {
  const count = results.length;
  if (count === 0) {
    return {
      count: 0,
      successCount: 0,
      failureCount: 0,
      errorRate: 0,
      minMs: 0,
      meanMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      maxMs: 0,
      totalDurationMs: roundMs(totalDurationMs),
      requestsPerSec: 0,
    };
  }

  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  const successCount = results.filter((r) => r.ok).length;
  const failureCount = count - successCount;
  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const safeDuration = Math.max(totalDurationMs, 0.001);

  return {
    count,
    successCount,
    failureCount,
    errorRate: Math.round((failureCount / count) * 10000) / 10000,
    minMs: roundMs(latencies[0]),
    meanMs: roundMs(sum / count),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    maxMs: roundMs(latencies[latencies.length - 1]),
    totalDurationMs: roundMs(totalDurationMs),
    requestsPerSec: Math.round((count / (safeDuration / 1000)) * 100) / 100,
  };
}
