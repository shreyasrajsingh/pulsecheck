# pulsecheck

Zero-dependency TypeScript CLI and library for HTTP health assertions and latency percentile benchmarking (`p50`, `p95`, `p99`), powered by native Node.js TypeScript execution and `fetch`.

## Features

- **Endpoint Health & JSON Assertions:** Verify HTTP status codes, maximum latency budgets, and nested JSON payload fields (`--expect-json meta.checks.0.up=true`).
- **Concurrent Benchmarking:** Fixed worker-pool load runner reporting throughput (`req/s`), error rate, status code distribution, and interpolated `min / mean / p50 / p95 / p99 / max` latencies.
- **Declarative Suites:** Run multi-endpoint smoke checks from a JSON config file with CI-friendly exit codes (`0` pass, `1` assertion failure, `2` usage error).
- **Multiple Output Formats:** `table` (terminal), `json` (pipelines), and `markdown` (PR comments / job summaries).
- **Zero Runtime Dependencies:** Uses only Node.js built-ins (`node:perf_hooks`, `node:fs/promises`, native `fetch`, `node:test`).

## Requirements

- **Node.js >= 22.18.0** (uses native TypeScript type-stripping; no build step required).

## Quickstart

```bash
git clone https://github.com/shreyasrajsingh/pulsecheck.git
cd pulsecheck

# Check endpoints with status & JSON assertions
node ./bin/pulsecheck.ts check https://api.github.com/zen --expect-status 200

# Benchmark an endpoint (100 requests, concurrency 10, markdown output)
node ./bin/pulsecheck.ts bench http://localhost:3000/health --requests 100 --concurrency 10 --format markdown

# Run the test suite
npm test
```

## Suite Configuration Example

```json
[
  {
    "name": "API Health",
    "url": "http://localhost:8080/health",
    "expectedStatus": 200,
    "maxLatencyMs": 150,
    "jsonAssertions": [{ "path": "status", "expected": "ok" }]
  }
]
```

```bash
node ./bin/pulsecheck.ts suite ./suite.json --format table
```

## Architecture & Design Trade-offs

- **Worker Pool vs. Unbounded `Promise.all`:** Benchmarks cap concurrent in-flight sockets with a shared cursor pool so high request counts don't exhaust file descriptors or skew tail latency via client-side queueing.
- **Erasable TypeScript:** Restricting syntax to `erasableSyntaxOnly` lets Node execute `.ts` sources directly while remaining `tsc --strict` compatible.

## License

[MIT](LICENSE)
