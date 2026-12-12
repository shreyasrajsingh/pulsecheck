#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { formatBenchmark, formatChecks } from "../src/format.ts";
import type { OutputFormat } from "../src/format.ts";
import { runBenchmark, runCheckSuite } from "../src/runner.ts";
import type {
  EndpointSpec,
  HttpMethod,
  JsonAssertion,
} from "../src/types.ts";

const HELP = `pulsecheck - HTTP health check & latency percentile CLI

Usage:
  pulsecheck check <url...> [options]
  pulsecheck bench <url> [options]
  pulsecheck suite <config.json> [--concurrency N] [--format table|json|markdown]

Options:
  --method <METHOD>         HTTP method (GET, HEAD, POST, PUT, DELETE, PATCH)
  --header <K: V>           Custom request header (repeatable)
  --timeout <ms>            Per-request timeout in ms (default: 5000)
  --expect-status <code>    Expected HTTP status code (default: 200)
  --expect-json <path=val>  Assert JSON response field equals value (repeatable)
  --max-latency <ms>        Fail check if latency exceeds threshold
  --requests <N>            Total requests for bench (default: 50)
  --concurrency <N>         Concurrent workers (default: 5)
  --format <fmt>            Output format: table | json | markdown (default: table)
  -h, --help                Show help
`;

interface ParsedArgs {
  command?: string;
  positionals: string[];
  method: HttpMethod;
  headers: Record<string, string>;
  timeoutMs: number;
  expectedStatus: number;
  jsonAssertions: JsonAssertion[];
  maxLatencyMs?: number;
  requests: number;
  concurrency: number;
  format: OutputFormat;
  help: boolean;
}

function parseArgs(argv: string[]): ParsedArgs {
  const [command, ...rest] = argv;
  const parsed: ParsedArgs = {
    command,
    positionals: [],
    method: "GET",
    headers: {},
    timeoutMs: 5000,
    expectedStatus: 200,
    jsonAssertions: [],
    requests: 50,
    concurrency: 5,
    format: "table",
    help: !command || command === "-h" || command === "--help",
  };

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token === "-h" || token === "--help") {
      parsed.help = true;
      continue;
    }
    if (!token.startsWith("--")) {
      parsed.positionals.push(token);
      continue;
    }

    const value = rest[++i];
    if (value === undefined) {
      throw new Error(`Missing value for option ${token}`);
    }

    switch (token) {
      case "--method":
        parsed.method = value.toUpperCase() as HttpMethod;
        break;
      case "--header": {
        const sep = value.indexOf(":");
        if (sep === -1) {
          throw new Error(`Invalid header "${value}", expected "Key: Value"`);
        }
        parsed.headers[value.slice(0, sep).trim()] = value.slice(sep + 1).trim();
        break;
      }
      case "--timeout":
        parsed.timeoutMs = Number(value);
        break;
      case "--expect-status":
        parsed.expectedStatus = Number(value);
        break;
      case "--expect-json": {
        const eq = value.indexOf("=");
        if (eq === -1) {
          throw new Error(
            `Invalid JSON assertion "${value}", expected "path=value"`
          );
        }
        parsed.jsonAssertions.push({
          path: value.slice(0, eq),
          expected: value.slice(eq + 1),
        });
        break;
      }
      case "--max-latency":
        parsed.maxLatencyMs = Number(value);
        break;
      case "--requests":
        parsed.requests = Number(value);
        break;
      case "--concurrency":
        parsed.concurrency = Number(value);
        break;
      case "--format":
        if (value !== "table" && value !== "json" && value !== "markdown") {
          throw new Error(`Invalid format "${value}"`);
        }
        parsed.format = value;
        break;
      default:
        throw new Error(`Unknown option: ${token}`);
    }
  }
  return parsed;
}

async function main(): Promise<void> {
  let args: ParsedArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }

  if (args.help) {
    console.log(HELP);
    process.exit(0);
  }

  if (args.command === "check") {
    if (args.positionals.length === 0) {
      console.error("Error: provide at least one URL to check.");
      process.exit(2);
    }
    const specs: EndpointSpec[] = args.positionals.map((url) => ({
      url,
      method: args.method,
      headers: args.headers,
      timeoutMs: args.timeoutMs,
      expectedStatus: args.expectedStatus,
      maxLatencyMs: args.maxLatencyMs,
      jsonAssertions: args.jsonAssertions,
    }));
    const results = await runCheckSuite(specs, args.concurrency);
    console.log(formatChecks(results, args.format));
    process.exit(results.every((r) => r.ok) ? 0 : 1);
  }

  if (args.command === "bench") {
    const url = args.positionals[0];
    if (!url) {
      console.error("Error: provide a URL to benchmark.");
      process.exit(2);
    }
    const report = await runBenchmark(
      {
        url,
        method: args.method,
        headers: args.headers,
        timeoutMs: args.timeoutMs,
        expectedStatus: args.expectedStatus,
      },
      args.requests,
      args.concurrency
    );
    console.log(formatBenchmark(report, args.format));
    process.exit(report.stats.failureCount === 0 ? 0 : 1);
  }

  if (args.command === "suite") {
    const configPath = args.positionals[0];
    if (!configPath) {
      console.error("Error: provide a path to a suite JSON config file.");
      process.exit(2);
    }
    const raw = await readFile(configPath, "utf8");
    const specs = JSON.parse(raw) as EndpointSpec[];
    const results = await runCheckSuite(specs, args.concurrency);
    console.log(formatChecks(results, args.format));
    process.exit(results.every((r) => r.ok) ? 0 : 1);
  }

  console.error(`Unknown command: ${args.command}\n`);
  console.log(HELP);
  process.exit(2);
}

await main();
