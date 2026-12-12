import { performance } from "node:perf_hooks";
import { roundMs, summarizeLatencies } from "./stats.ts";
import type {
  BenchmarkReport,
  EndpointSpec,
  JsonAssertion,
  ProbeResult,
} from "./types.ts";

/**
 * Resolves a dotted path like "data.status" or "items.0.id" from parsed JSON.
 */
export function getJsonPath(root: unknown, dottedPath: string): unknown {
  const segments = dottedPath.split(".").filter(Boolean);
  let current: unknown = root;
  for (const segment of segments) {
    if (current === null || typeof current !== "object") {
      return undefined;
    }
    if (Array.isArray(current)) {
      const idx = Number(segment);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return undefined;
      }
      current = current[idx];
    } else {
      current = (current as Record<string, unknown>)[segment];
    }
  }
  return current;
}

function evaluateJsonAssertions(
  rawBody: string,
  assertions: JsonAssertion[]
): string[] {
  if (assertions.length === 0) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return ["Response body is not valid JSON"];
  }

  const failures: string[] = [];
  for (const assertion of assertions) {
    const actual = getJsonPath(parsed, assertion.path);
    const actualStr = actual === undefined ? "<missing>" : String(actual);
    if (actualStr !== assertion.expected) {
      failures.push(
        `JSON "${assertion.path}": expected "${assertion.expected}", got "${actualStr}"`
      );
    }
  }
  return failures;
}

export async function probeEndpoint(spec: EndpointSpec): Promise<ProbeResult> {
  const method = spec.method ?? "GET";
  const timeoutMs = spec.timeoutMs ?? 5000;
  const expectedStatus = spec.expectedStatus ?? 200;
  const name = spec.name ?? spec.url;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();

  try {
    const response = await fetch(spec.url, {
      method,
      headers: spec.headers,
      body: method === "GET" || method === "HEAD" ? undefined : spec.body,
      signal: controller.signal,
    });

    const bodyText = method === "HEAD" ? "" : await response.text();
    const latencyMs = roundMs(performance.now() - started);
    const failures: string[] = [];

    if (response.status !== expectedStatus) {
      failures.push(
        `Status ${response.status} !== expected ${expectedStatus}`
      );
    }

    if (spec.maxLatencyMs !== undefined && latencyMs > spec.maxLatencyMs) {
      failures.push(
        `Latency ${latencyMs}ms exceeded max ${spec.maxLatencyMs}ms`
      );
    }

    if (spec.jsonAssertions && spec.jsonAssertions.length > 0) {
      failures.push(...evaluateJsonAssertions(bodyText, spec.jsonAssertions));
    }

    return {
      name,
      url: spec.url,
      method,
      ok: failures.length === 0,
      status: response.status,
      latencyMs,
      bytes: Buffer.byteLength(bodyText, "utf8"),
      failures,
    };
  } catch (err) {
    const latencyMs = roundMs(performance.now() - started);
    const message =
      err instanceof Error && err.name === "AbortError"
        ? `Timed out after ${timeoutMs}ms`
        : err instanceof Error
          ? err.message
          : String(err);

    return {
      name,
      url: spec.url,
      method,
      ok: false,
      status: null,
      latencyMs,
      bytes: 0,
      failures: [message],
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runCheckSuite(
  specs: EndpointSpec[],
  concurrency = 4
): Promise<ProbeResult[]> {
  return runWithPool(specs, concurrency, probeEndpoint);
}

export async function runBenchmark(
  spec: EndpointSpec,
  totalRequests: number,
  concurrency: number
): Promise<BenchmarkReport> {
  const safeRequests = Math.max(1, totalRequests);
  const safeConcurrency = Math.max(1, Math.min(concurrency, safeRequests));
  const tasks = Array.from({ length: safeRequests }, () => spec);

  const started = performance.now();
  const results = await runWithPool(tasks, safeConcurrency, probeEndpoint);
  const totalDurationMs = performance.now() - started;

  const statusCounts: Record<string, number> = {};
  const sampleErrors: string[] = [];

  for (const res of results) {
    const key = res.status === null ? "ERR" : String(res.status);
    statusCounts[key] = (statusCounts[key] ?? 0) + 1;
    if (!res.ok && sampleErrors.length < 5) {
      sampleErrors.push(res.failures[0] ?? res.error ?? "Unknown failure");
    }
  }

  return {
    url: spec.url,
    method: spec.method ?? "GET",
    concurrency: safeConcurrency,
    stats: summarizeLatencies(results, totalDurationMs),
    statusCounts,
    sampleErrors,
  };
}

async function runWithPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}
