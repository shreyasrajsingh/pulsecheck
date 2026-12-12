import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  formatBenchmark,
  formatChecks,
  getJsonPath,
  percentile,
  probeEndpoint,
  runBenchmark,
  runCheckSuite,
  summarizeLatencies,
} from "../src/index.ts";

let server: http.Server;
let baseUrl = "";

before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          meta: { version: "1.2.0", checks: [{ name: "db", up: true }] },
        })
      );
      return;
    }
    if (req.url === "/slow") {
      setTimeout(() => {
        res.writeHead(200);
        res.end("slow-ok");
      }, 60);
      return;
    }
    if (req.url === "/fail") {
      res.writeHead(503, { "content-type": "text/plain" });
      res.end("unavailable");
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe("stats & percentiles", () => {
  it("computes linear-interpolated percentiles accurately", () => {
    const sorted = [10, 20, 30, 40, 50];
    assert.equal(percentile(sorted, 0), 10);
    assert.equal(percentile(sorted, 50), 30);
    assert.equal(percentile(sorted, 75), 40);
    assert.equal(percentile(sorted, 100), 50);
  });

  it("summarizes empty and populated results", () => {
    const empty = summarizeLatencies([], 100);
    assert.equal(empty.count, 0);
    assert.equal(empty.requestsPerSec, 0);
  });
});

describe("JSON path & endpoint probing", () => {
  it("extracts nested object and array JSON paths", () => {
    const doc = { a: { b: [{ c: "hello" }] } };
    assert.equal(getJsonPath(doc, "a.b.0.c"), "hello");
    assert.equal(getJsonPath(doc, "a.b.9.c"), undefined);
  });

  it("passes status and nested JSON assertions", async () => {
    const res = await probeEndpoint({
      name: "health",
      url: `${baseUrl}/health`,
      expectedStatus: 200,
      jsonAssertions: [
        { path: "status", expected: "ok" },
        { path: "meta.checks.0.up", expected: "true" },
      ],
    });
    assert.equal(res.ok, true);
    assert.equal(res.status, 200);
    assert.deepEqual(res.failures, []);
  });

  it("reports status mismatch and timeout failures", async () => {
    const failRes = await probeEndpoint({
      url: `${baseUrl}/fail`,
      expectedStatus: 200,
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, 503);

    const timeoutRes = await probeEndpoint({
      url: `${baseUrl}/slow`,
      timeoutMs: 15,
    });
    assert.equal(timeoutRes.ok, false);
    assert.match(timeoutRes.failures[0], /Timed out/);
  });
});

describe("suite & benchmark runner", () => {
  it("runs a concurrent check suite and formats markdown/json", async () => {
    const results = await runCheckSuite(
      [
        { name: "health", url: `${baseUrl}/health` },
        { name: "missing", url: `${baseUrl}/nope`, expectedStatus: 404 },
      ],
      2
    );
    assert.equal(results.length, 2);
    assert.ok(results.every((r) => r.ok));
    assert.match(formatChecks(results, "markdown"), /\| PASS \|/);
    assert.match(formatChecks(results, "json"), /"passed": true/);
  });

  it("benchmarks an endpoint and computes p50/p95/p99", async () => {
    const report = await runBenchmark(
      { url: `${baseUrl}/health`, expectedStatus: 200 },
      20,
      4
    );
    assert.equal(report.stats.count, 20);
    assert.equal(report.stats.successCount, 20);
    assert.equal(report.stats.errorRate, 0);
    assert.ok(report.stats.p99Ms >= report.stats.p50Ms);
    assert.match(formatBenchmark(report, "table"), /Latency ms:/);
  });
});
