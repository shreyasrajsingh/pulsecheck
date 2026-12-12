import type { BenchmarkReport, ProbeResult } from "./types.ts";

export type OutputFormat = "table" | "json" | "markdown";

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + " ".repeat(width - text.length);
}

export function formatChecks(
  results: ProbeResult[],
  format: OutputFormat
): string {
  if (format === "json") {
    return JSON.stringify(
      {
        passed: results.every((r) => r.ok),
        total: results.length,
        results,
      },
      null,
      2
    );
  }

  if (format === "markdown") {
    const lines = [
      "| Status | Method | Target | HTTP | Latency | Details |",
      "| :--- | :--- | :--- | :--- | ---: | :--- |",
    ];
    for (const r of results) {
      const state = r.ok ? "PASS" : "FAIL";
      const code = r.status ?? "ERR";
      const details = r.ok ? `${r.bytes} B` : r.failures.join("; ");
      lines.push(
        `| ${state} | ${r.method} | ${r.name} | ${code} | ${r.latencyMs} ms | ${details} |`
      );
    }
    return lines.join("\n");
  }

  const rows = results.map((r) => ({
    state: r.ok ? "PASS" : "FAIL",
    method: r.method,
    target: r.name,
    status: r.status === null ? "ERR" : String(r.status),
    latency: `${r.latencyMs} ms`,
    detail: r.ok ? `${r.bytes} B` : r.failures.join("; "),
  }));

  const widths = {
    state: 6,
    method: 7,
    target: Math.max(6, ...rows.map((r) => r.target.length)),
    status: 6,
    latency: Math.max(7, ...rows.map((r) => r.latency.length)),
  };

  const header = `${pad("STATE", widths.state)} ${pad("METHOD", widths.method)} ${pad("TARGET", widths.target)} ${pad("CODE", widths.status)} ${pad("LATENCY", widths.latency)} DETAILS`;
  const divider = "-".repeat(header.length);
  const body = rows.map(
    (r) =>
      `${pad(r.state, widths.state)} ${pad(r.method, widths.method)} ${pad(r.target, widths.target)} ${pad(r.status, widths.status)} ${pad(r.latency, widths.latency)} ${r.detail}`
  );

  return [header, divider, ...body].join("\n");
}

export function formatBenchmark(
  report: BenchmarkReport,
  format: OutputFormat
): string {
  if (format === "json") {
    return JSON.stringify(report, null, 2);
  }

  const { stats } = report;
  if (format === "markdown") {
    return [
      `### Benchmark: \`${report.method} ${report.url}\``,
      "",
      `- **Requests:** ${stats.count} (concurrency: ${report.concurrency})`,
      `- **Success / Failure:** ${stats.successCount} / ${stats.failureCount} (error rate ${(stats.errorRate * 100).toFixed(2)}%)`,
      `- **Throughput:** ${stats.requestsPerSec} req/s over ${stats.totalDurationMs} ms`,
      "",
      "| Min | Mean | p50 | p95 | p99 | Max |",
      "| ---: | ---: | ---: | ---: | ---: | ---: |",
      `| ${stats.minMs} ms | ${stats.meanMs} ms | ${stats.p50Ms} ms | ${stats.p95Ms} ms | ${stats.p99Ms} ms | ${stats.maxMs} ms |`,
    ].join("\n");
  }

  const lines = [
    `Target:      ${report.method} ${report.url}`,
    `Requests:    ${stats.count} total, concurrency=${report.concurrency}`,
    `Results:     ${stats.successCount} ok, ${stats.failureCount} failed (${(stats.errorRate * 100).toFixed(2)}% error rate)`,
    `Throughput:  ${stats.requestsPerSec} req/s (${stats.totalDurationMs} ms elapsed)`,
    `Latency ms:  min=${stats.minMs}  mean=${stats.meanMs}  p50=${stats.p50Ms}  p95=${stats.p95Ms}  p99=${stats.p99Ms}  max=${stats.maxMs}`,
    `HTTP codes:  ${Object.entries(report.statusCounts)
      .map(([k, v]) => `${k}:${v}`)
      .join("  ")}`,
  ];

  if (report.sampleErrors.length > 0) {
    lines.push(`Errors:      ${report.sampleErrors.join(" | ")}`);
  }
  return lines.join("\n");
}
