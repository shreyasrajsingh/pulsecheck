export type HttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "DELETE" | "PATCH";

export interface JsonAssertion {
  path: string;
  expected: string;
}

export interface EndpointSpec {
  name?: string;
  url: string;
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  expectedStatus?: number;
  maxLatencyMs?: number;
  jsonAssertions?: JsonAssertion[];
}

export interface ProbeResult {
  name: string;
  url: string;
  method: HttpMethod;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  bytes: number;
  failures: string[];
  error?: string;
}

export interface LatencyStats {
  count: number;
  successCount: number;
  failureCount: number;
  errorRate: number;
  minMs: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  totalDurationMs: number;
  requestsPerSec: number;
}

export interface BenchmarkReport {
  url: string;
  method: HttpMethod;
  concurrency: number;
  stats: LatencyStats;
  statusCounts: Record<string, number>;
  sampleErrors: string[];
}
