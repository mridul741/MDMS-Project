#!/usr/bin/env node
/**
 * MDMS reading simulator.
 *
 * Streams realistic cumulative meter readings into the .NET API
 * (POST /api/readings/ingest) so dashboards, charts and alert rules have live data.
 *
 *   npm run simulate              # 10–30 s per meter
 *   npm run simulate:fast         # 2–5 s per meter, for demos
 *   npm run simulate -- --help    # all options
 *
 * Configuration: defaults < --fast preset < SIM_* environment variables < CLI flags.
 * Stop with Ctrl+C; a summary is printed on exit.
 */
import { pathToFileURL } from "node:url";
// Shared audit structure + never-throwing logger (same module the frontend uses).
import { createAuditLogger } from "../src/shared/audit/auditCore.ts";

export const DEFAULT_CONFIG = Object.freeze({
  apiUrl: "http://localhost:5010/api",
  ingestKey: "mdms-dev-ingest-key",
  intervalMinSec: 10,
  intervalMaxSec: 30,
  flushSec: 5,
  meterRefreshSec: 60,
  noise: 0.08,
  spikeProbability: 0.02,
  spikeMinMultiplier: 3,
  spikeMaxMultiplier: 5,
  gapProbability: 0.03,
  outageProbability: 0.005,
  outageMinMinutes: 3,
  outageMaxMinutes: 10,
  zones: [],
  meters: [],
  timeZone: "Asia/Kolkata",
  verbose: false,
});

export const FAST_PRESET = Object.freeze({
  intervalMinSec: 2,
  intervalMaxSec: 5,
  flushSec: 2,
  meterRefreshSec: 20,
  outageMinMinutes: 1,
  outageMaxMinutes: 3,
});

const OPTIONS = [
  { key: "apiUrl", env: "SIM_API_URL", flag: "api-url", type: "string", help: "Backend API base URL" },
  { key: "ingestKey", env: "SIM_INGEST_KEY", flag: "ingest-key", type: "string", help: "Value sent as X-Ingest-Key" },
  { key: "intervalMinSec", env: "SIM_INTERVAL_MIN_SEC", flag: "interval-min", type: "number", help: "Min seconds between readings per meter" },
  { key: "intervalMaxSec", env: "SIM_INTERVAL_MAX_SEC", flag: "interval-max", type: "number", help: "Max seconds between readings per meter" },
  { key: "flushSec", env: "SIM_FLUSH_SEC", flag: "flush", type: "number", help: "Seconds between batch uploads (one log line each)" },
  { key: "meterRefreshSec", env: "SIM_METER_REFRESH_SEC", flag: "meter-refresh", type: "number", help: "Seconds between meter list refreshes" },
  { key: "noise", env: "SIM_NOISE", flag: "noise", type: "fraction", help: "Random variation, e.g. 0.08 = ±8%" },
  { key: "spikeProbability", env: "SIM_SPIKE_PROBABILITY", flag: "spike-probability", type: "fraction", help: "Chance a reading is a spike" },
  { key: "spikeMinMultiplier", env: "SIM_SPIKE_MIN_MULTIPLIER", flag: "spike-min", type: "number", help: "Smallest spike multiplier" },
  { key: "spikeMaxMultiplier", env: "SIM_SPIKE_MAX_MULTIPLIER", flag: "spike-max", type: "number", help: "Largest spike multiplier" },
  { key: "gapProbability", env: "SIM_GAP_PROBABILITY", flag: "gap-probability", type: "fraction", help: "Chance a meter skips one cycle" },
  { key: "outageProbability", env: "SIM_OUTAGE_PROBABILITY", flag: "outage-probability", type: "fraction", help: "Chance a meter goes silent for minutes" },
  { key: "outageMinMinutes", env: "SIM_OUTAGE_MIN_MINUTES", flag: "outage-min", type: "number", help: "Shortest silent period (minutes)" },
  { key: "outageMaxMinutes", env: "SIM_OUTAGE_MAX_MINUTES", flag: "outage-max", type: "number", help: "Longest silent period (minutes)" },
  { key: "zones", env: "SIM_ZONES", flag: "zones", type: "list", help: "Zone ids to simulate, e.g. 1,3 (default: all)" },
  { key: "meters", env: "SIM_METERS", flag: "meters", type: "list", help: "Meter ids or numbers, e.g. 1,MTR-1002 (default: all)" },
  { key: "timeZone", env: "SIM_TIMEZONE", flag: "timezone", type: "string", help: "IANA time zone for the daily load pattern" },
  { key: "verbose", env: "SIM_VERBOSE", flag: "verbose", type: "boolean", help: "Log every reading, gap and spike" },
];

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

function parseValue(option, raw, source) {
  const text = String(raw).trim();
  switch (option.type) {
    case "string":
      return text;
    case "boolean":
      return !["0", "false", "no", "off", ""].includes(text.toLowerCase());
    case "list":
      return text ? text.split(",").map((item) => item.trim()).filter(Boolean) : [];
    case "number":
    case "fraction": {
      const value = Number(text);
      if (text === "" || !Number.isFinite(value)) {
        throw new Error(`${source}: "${raw}" is not a number.`);
      }
      return value;
    }
    default:
      throw new Error(`Unknown option type ${option.type}`);
  }
}

/**
 * Builds the simulator config from CLI args and environment variables.
 * Returns { config, help }.
 */
export function parseConfig({ argv = [], env = {} } = {}) {
  const fast = argv.includes("--fast");
  const help = argv.includes("--help") || argv.includes("-h");
  const config = { ...DEFAULT_CONFIG, ...(fast ? FAST_PRESET : {}) };

  for (const option of OPTIONS) {
    if (env[option.env] !== undefined && env[option.env] !== "") {
      config[option.key] = parseValue(option, env[option.env], option.env);
    }
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--fast" || arg === "--help" || arg === "-h") continue;
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument "${arg}". Use --help for options.`);
    }
    const [name, inlineValue] = arg.slice(2).split(/=(.*)/s, 2);
    const option = OPTIONS.find((item) => item.flag === name);
    if (!option) {
      throw new Error(`Unknown option "--${name}". Use --help for options.`);
    }
    let raw = inlineValue;
    if (raw === undefined) {
      if (option.type === "boolean") {
        raw = "true";
      } else {
        raw = argv[++i];
        if (raw === undefined) throw new Error(`--${name} needs a value.`);
      }
    }
    config[option.key] = parseValue(option, raw, `--${name}`);
  }

  config.apiUrl = config.apiUrl.replace(/\/+$/, "");
  validateConfig(config);
  return { config, help };
}

export function validateConfig(config) {
  const errors = [];
  const positive = ["intervalMinSec", "intervalMaxSec", "flushSec", "meterRefreshSec", "outageMinMinutes", "outageMaxMinutes"];
  for (const key of positive) {
    if (!(config[key] > 0)) errors.push(`${key} must be greater than 0.`);
  }
  for (const option of OPTIONS.filter((item) => item.type === "fraction")) {
    const value = config[option.key];
    if (!(value >= 0 && value <= 1)) errors.push(`${option.key} must be between 0 and 1.`);
  }
  if (config.intervalMaxSec < config.intervalMinSec) errors.push("intervalMaxSec must be >= intervalMinSec.");
  if (config.outageMaxMinutes < config.outageMinMinutes) errors.push("outageMaxMinutes must be >= outageMinMinutes.");
  if (!(config.spikeMinMultiplier >= 1)) errors.push("spikeMinMultiplier must be >= 1.");
  if (config.spikeMaxMultiplier < config.spikeMinMultiplier) errors.push("spikeMaxMultiplier must be >= spikeMinMultiplier.");
  if (!/^https?:\/\//i.test(config.apiUrl)) errors.push("apiUrl must start with http:// or https://.");
  if (!config.ingestKey) errors.push("ingestKey is required.");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: config.timeZone });
  } catch {
    errors.push(`timeZone "${config.timeZone}" is not a valid IANA time zone.`);
  }
  if (errors.length) {
    throw new Error(`Invalid simulator configuration:\n  - ${errors.join("\n  - ")}`);
  }
}

export function formatHelp() {
  const rows = OPTIONS.map((option) => {
    const flag = `--${option.flag}${option.type === "boolean" ? "" : "=<value>"}`;
    return `  ${flag.padEnd(30)} ${option.env.padEnd(26)} ${option.help} (default: ${formatDefault(DEFAULT_CONFIG[option.key])})`;
  });
  return [
    "MDMS reading simulator — streams live readings into the backend API.",
    "",
    "Usage: npm run simulate [-- <options>]   |   npm run simulate:fast",
    "",
    "  --fast                         Demo preset: 2–5 s intervals, 2 s uploads, 1–3 min outages",
    "  --help                         Show this help",
    ...rows,
    "",
    "Precedence: defaults < --fast < SIM_* environment variables < CLI flags.",
  ].join("\n");
}

function formatDefault(value) {
  if (Array.isArray(value)) return value.length ? value.join(",") : "all";
  return String(value);
}

// ---------------------------------------------------------------------------
// Consumption model (pure, unit-tested)
// ---------------------------------------------------------------------------

/**
 * Relative household load by local hour: low overnight, morning peak around 7–9,
 * evening peak around 18–22. Averages to roughly 1.0 over a day.
 */
const LOAD_CURVE = [
  [0, 0.4], [4, 0.35], [6, 0.6], [7, 1.3], [8, 1.7], [9, 1.25], [10, 0.85],
  [13, 0.8], [16, 0.85], [17, 1.05], [18, 1.6], [19, 1.95], [21, 1.85],
  [22, 1.25], [23, 0.7], [24, 0.4],
];

export function loadProfile(hour) {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < LOAD_CURVE.length; i++) {
    const [h1, v1] = LOAD_CURVE[i];
    if (h <= h1) {
      const [h0, v0] = LOAD_CURVE[i - 1];
      return v0 + ((v1 - v0) * (h - h0)) / (h1 - h0);
    }
  }
  return LOAD_CURVE[0][1];
}

const hourFormatters = new Map();

/** Fractional local hour (0–24) of a timestamp in the given IANA time zone. */
export function localHour(date, timeZone) {
  let formatter = hourFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    hourFormatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return (Number(parts.hour) % 24) + Number(parts.minute) / 60 + Number(parts.second) / 3600;
}

/** Average load in kW for a meter: stable per meter, scaled by tariff category. */
export function baseLoadKw(meter) {
  const hash = (Math.imul(Number(meter.id) || 0, 2654435761) >>> 0) / 2 ** 32;
  const residentialKw = 0.35 + hash * 0.3; // ~8–16 kWh/day, like the seeded history
  const category = String(meter.tariffCategory ?? "").toLowerCase();
  const factor = category.includes("commercial") ? 3 : category.includes("ev") ? 1.6 : 1;
  return residentialKw * factor;
}

export function randomBetween(rng, min, max) {
  return min + rng() * (max - min);
}

/** kWh used between two instants, following the daily curve with ±noise variation. */
export function intervalEnergyKwh({ baseKw, fromMs, toMs, timeZone, noise, rng }) {
  const hours = Math.max(0, toMs - fromMs) / 3_600_000;
  const midpoint = new Date((fromMs + toMs) / 2);
  const variation = 1 + randomBetween(rng, -noise, noise);
  return Math.max(0, baseKw * loadProfile(localHour(midpoint, timeZone)) * hours * variation);
}

/**
 * What a meter does when its cycle comes due:
 *   { kind: "outage" } – goes silent for several minutes
 *   { kind: "gap" }    – skips this one reading
 *   { kind: "reading", spike } – reports a reading (spike = 3–5x consumption)
 */
export function decideCycle(rng, config) {
  if (rng() < config.outageProbability) return { kind: "outage" };
  if (rng() < config.gapProbability) return { kind: "gap" };
  return { kind: "reading", spike: rng() < config.spikeProbability };
}

/** Applies zone/meter filters. Returns { selected, inactive } (selected = active only). */
export function selectMeters(meters, config) {
  const zones = new Set(config.zones.map(String));
  const wanted = new Set(config.meters.map((item) => String(item).toLowerCase()));
  const inScope = meters.filter((meter) => {
    if (zones.size && !zones.has(String(meter.zoneId))) return false;
    if (
      wanted.size &&
      !wanted.has(String(meter.id)) &&
      !wanted.has(String(meter.meterNumber).toLowerCase())
    ) {
      return false;
    }
    return true;
  });
  return {
    selected: inScope.filter((meter) => meter.status === "Active"),
    inactive: inScope.filter((meter) => meter.status !== "Active"),
  };
}

export function roundReading(value) {
  return Math.round(value * 10_000) / 10_000;
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

const MAX_BATCH = 500;
const MAX_QUEUE = 20_000;

class FatalError extends Error {}

function timeLabel(date = new Date()) {
  return date.toTimeString().slice(0, 8);
}

export async function runSimulator(config, { log = console.log, rng = Math.random } = {}) {
  const headers = { "Content-Type": "application/json", "X-Ingest-Key": config.ingestKey };
  const meters = new Map();
  let queue = [];
  let cycle = 0;
  let stopping = false;
  const startedAt = Date.now();
  const totals = {
    generated: 0, accepted: 0, rejected: 0, spikes: 0, gaps: 0, outages: 0,
    failedRequests: 0, kwh: 0, byZone: new Map(),
  };
  let window = { spikes: 0, gaps: 0, outages: 0 };

  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(`${config.apiUrl}${path}`, {
        ...options,
        headers,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (cause) {
      throw new Error(`API unreachable at ${config.apiUrl} (${cause.cause?.code ?? cause.message})`);
    }
    if (response.status === 401) throw new FatalError("Ingest key rejected (401). Check SIM_INGEST_KEY / ReadingIngestion:ApiKey.");
    if (response.status === 503) throw new FatalError("Reading ingestion is disabled on the API: configure ReadingIngestion:ApiKey.");
    if (response.status === 404) throw new FatalError(`${path} not found (404). Is the backend up to date?`);
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status} from ${path}: ${body.slice(0, 200)}`);
    }
    return response.json();
  }

  function initMeter(apiMeter, nowMs) {
    const lastAt = apiMeter.lastReadingAt ? Date.parse(apiMeter.lastReadingAt) : NaN;
    const lookbackMs = randomBetween(rng, config.intervalMinSec, config.intervalMaxSec) * 1000;
    // Continue from the latest stored reading if recent; otherwise start a fresh interval
    // so a meter that was idle for hours does not report one huge jump.
    const lastTs = Number.isFinite(lastAt) && lastAt > nowMs - lookbackMs ? lastAt : nowMs - lookbackMs;
    return {
      id: apiMeter.id,
      meterNumber: apiMeter.meterNumber,
      zoneId: apiMeter.zoneId,
      baseKw: baseLoadKw(apiMeter),
      value: Number(apiMeter.lastReading) || 0,
      lastTs,
      nextDue: nowMs + rng() * config.intervalMaxSec * 1000,
      silentUntil: 0,
      needsResync: false,
    };
  }

  async function refreshMeters({ initial = false } = {}) {
    const apiMeters = await request("/readings/ingest/meters");
    const { selected, inactive } = selectMeters(apiMeters, config);
    const now = Date.now();
    const selectedIds = new Set(selected.map((meter) => meter.id));

    for (const [id, state] of meters) {
      if (!selectedIds.has(id)) {
        meters.delete(id);
        log(`[${timeLabel()}] ${state.meterNumber} is no longer active — stopped simulating it`);
      }
    }
    for (const apiMeter of selected) {
      const state = meters.get(apiMeter.id);
      if (!state) {
        meters.set(apiMeter.id, initMeter(apiMeter, now));
        if (!initial) log(`[${timeLabel()}] ${apiMeter.meterNumber} is now active — simulating it`);
      } else if (state.needsResync) {
        const fresh = initMeter(apiMeter, now);
        Object.assign(state, { value: fresh.value, lastTs: fresh.lastTs, needsResync: false });
      }
    }
    return { selected, inactive, total: apiMeters.length };
  }

  function tick() {
    const now = Date.now();
    for (const meter of meters.values()) {
      if (now < meter.nextDue || meter.needsResync) continue;
      meter.nextDue = now + randomBetween(rng, config.intervalMinSec, config.intervalMaxSec) * 1000;
      if (now <= meter.lastTs) continue;

      const outcome = decideCycle(rng, config);
      if (outcome.kind === "outage") {
        const minutes = randomBetween(rng, config.outageMinMinutes, config.outageMaxMinutes);
        meter.silentUntil = now + minutes * 60_000;
        meter.nextDue = meter.silentUntil;
        window.outages++;
        log(`[${timeLabel()}]   ${meter.meterNumber} went silent for ${minutes.toFixed(1)} min`);
        continue;
      }
      if (outcome.kind === "gap") {
        window.gaps++;
        if (config.verbose) log(`[${timeLabel()}]   ${meter.meterNumber} skipped a cycle`);
        continue;
      }

      // The register keeps counting through gaps/outages, so the next reading covers them.
      let kwh = intervalEnergyKwh({
        baseKw: meter.baseKw,
        fromMs: meter.lastTs,
        toMs: now,
        timeZone: config.timeZone,
        noise: config.noise,
        rng,
      });
      let multiplier = 1;
      if (outcome.spike) {
        multiplier = randomBetween(rng, config.spikeMinMultiplier, config.spikeMaxMultiplier);
        kwh *= multiplier;
        window.spikes++;
      }

      meter.value = roundReading(meter.value + kwh);
      meter.lastTs = now;
      queue.push({
        meterId: meter.id,
        readingValue: meter.value,
        timestamp: new Date(now).toISOString(),
        source: "Simulator",
        notes: outcome.spike ? `Simulated spike (${multiplier.toFixed(1)}x)` : "Simulated interval read",
        zoneId: meter.zoneId,
        kwh,
      });
      if (config.verbose || outcome.spike) {
        log(
          `[${timeLabel()}]   ${meter.meterNumber}${outcome.spike ? ` SPIKE ${multiplier.toFixed(1)}x` : ""}` +
          ` +${kwh.toFixed(4)} kWh → ${meter.value.toFixed(4)}`,
        );
      }
    }
    if (queue.length > MAX_QUEUE) {
      const dropped = queue.length - MAX_QUEUE;
      queue = queue.slice(dropped);
      log(`[${timeLabel()}] queue full — dropped ${dropped} oldest readings`);
    }
  }

  async function flush({ final = false } = {}) {
    const events = window;
    window = { spikes: 0, gaps: 0, outages: 0 };
    totals.spikes += events.spikes;
    totals.gaps += events.gaps;
    totals.outages += events.outages;
    if (queue.length === 0) return;

    cycle++;
    const batchSource = queue;
    queue = [];
    let accepted = 0;
    let rejected = 0;
    const rejectionCodes = new Map();

    for (let start = 0; start < batchSource.length; start += MAX_BATCH) {
      const batch = batchSource.slice(start, start + MAX_BATCH);
      try {
        const result = await request("/readings/ingest", {
          method: "POST",
          body: JSON.stringify({
            readings: batch.map(({ meterId, readingValue, timestamp, source, notes }) => ({
              meterId, readingValue, timestamp, source, notes,
            })),
          }),
        });
        const rejectedIndexes = new Set();
        for (const rejection of result.rejections ?? []) {
          rejectedIndexes.add(rejection.index);
          rejectionCodes.set(rejection.code, (rejectionCodes.get(rejection.code) ?? 0) + 1);
          const meter = meters.get(rejection.meterId);
          if (rejection.code === "MeterInactive" || rejection.code === "MeterNotFound") {
            meters.delete(rejection.meterId);
          } else if (meter) {
            meter.needsResync = true; // take the server's register value on next refresh
          }
        }
        batch.forEach((reading, index) => {
          if (rejectedIndexes.has(index)) return;
          totals.kwh += reading.kwh;
          totals.byZone.set(reading.zoneId, (totals.byZone.get(reading.zoneId) ?? 0) + 1);
        });
        accepted += result.accepted ?? 0;
        rejected += result.rejected ?? 0;
      } catch (error) {
        if (error instanceof FatalError) throw error;
        totals.failedRequests++;
        // Keep unsent readings (in order) for the next flush unless we are shutting down.
        const unsent = batchSource.slice(start);
        if (!final) queue = unsent.concat(queue);
        log(`[${timeLabel()}] #${cycle} upload failed: ${error.message}` +
          (final ? ` — ${unsent.length} readings not sent` : ` — ${unsent.length} readings queued for retry`));
        break;
      }
    }

    totals.generated += batchSource.length;
    totals.accepted += accepted;
    totals.rejected += rejected;
    if (accepted || rejected) {
      const rejectionText = rejected
        ? ` rejected ${rejected} (${[...rejectionCodes].map(([code, n]) => `${code}:${n}`).join(", ")})`
        : "";
      const silent = [...meters.values()].filter((meter) => meter.silentUntil > Date.now()).length;
      log(
        `[${timeLabel()}] #${cycle} sent ${accepted + rejected} · ok ${accepted}${rejectionText}` +
        ` | spikes ${events.spikes} · gaps ${events.gaps} · new outages ${events.outages} · silent ${silent}` +
        ` | meters ${meters.size}`,
      );
    }
  }

  function printSummary() {
    const minutes = (Date.now() - startedAt) / 60_000;
    const zones = [...totals.byZone]
      .sort(([a], [b]) => a - b)
      .map(([zoneId, count]) => `zone ${zoneId}: ${count}`)
      .join(", ");
    log("");
    log("Simulator summary");
    log(`  runtime          ${minutes.toFixed(1)} min, ${cycle} uploads`);
    log(`  readings         ${totals.accepted} accepted, ${totals.rejected} rejected, ${totals.generated} generated`);
    log(`  per zone         ${zones || "—"}`);
    log(`  events           ${totals.spikes} spikes, ${totals.gaps} skipped cycles, ${totals.outages} outages`);
    log(`  energy recorded  ${totals.kwh.toFixed(3)} kWh`);
    if (totals.failedRequests) log(`  failed uploads   ${totals.failedRequests}`);
  }

  // --- start up -----------------------------------------------------------
  log(`MDMS reading simulator → ${config.apiUrl}`);
  log(
    `  every ${config.intervalMinSec}–${config.intervalMaxSec}s per meter · upload every ${config.flushSec}s · ` +
    `spikes ${(config.spikeProbability * 100).toFixed(1)}% · gaps ${(config.gapProbability * 100).toFixed(1)}% · ` +
    `outages ${(config.outageProbability * 100).toFixed(1)}% (${config.outageMinMinutes}–${config.outageMaxMinutes} min) · ` +
    `pattern ${config.timeZone}`,
  );

  let firstLoad;
  for (;;) {
    try {
      firstLoad = await refreshMeters({ initial: true });
      break;
    } catch (error) {
      if (error instanceof FatalError) throw error;
      log(`[${timeLabel()}] ${error.message} — retrying in 5s (Ctrl+C to quit)`);
      const waited = await new Promise((resolve) => {
        const onInterrupt = () => {
          clearTimeout(timer);
          resolve(false);
        };
        const timer = setTimeout(() => {
          process.off("SIGINT", onInterrupt);
          resolve(true);
        }, 5000);
        process.once("SIGINT", onInterrupt);
      });
      if (!waited) return 0;
    }
  }

  const scope = [
    config.zones.length ? `zones ${config.zones.join(",")}` : "all zones",
    config.meters.length ? `meters ${config.meters.join(",")}` : null,
  ].filter(Boolean).join(", ");
  log(
    `  ${firstLoad.selected.length} active meters selected (${scope}); ` +
    `${firstLoad.inactive.length} inactive skipped; ${firstLoad.total} meters total`,
  );
  if (firstLoad.selected.length === 0) {
    log("  Nothing to simulate — check --zones / --meters.");
    return 0;
  }
  log("  Press Ctrl+C to stop.\n");

  // Audit start/stop (actor "simulator", via the ingest key). Never blocks or breaks the run.
  const logAudit = createAuditLogger(
    (payload) => request("/audit-logs", { method: "POST", body: JSON.stringify(payload) }),
    { onError: (error) => log(`[${timeLabel()}] audit event not recorded: ${error?.message ?? error}`) },
  );
  void logAudit({
    action: "SIMULATOR_START",
    resourceType: "Simulator",
    description: `Reading simulator started for ${firstLoad.selected.length} meters (${scope})`,
    metadata: {
      meters: firstLoad.selected.length,
      intervalSec: [config.intervalMinSec, config.intervalMaxSec],
      spikeProbability: config.spikeProbability,
      gapProbability: config.gapProbability,
      outageProbability: config.outageProbability,
      zones: config.zones,
    },
  });

  // --- main loop ----------------------------------------------------------
  let flushing = Promise.resolve();
  let fatal = null;
  const runFlush = (options) => {
    flushing = flushing.then(() => flush(options)).catch((error) => {
      fatal = error;
      shutdown(1);
    });
    return flushing;
  };

  const tickTimer = setInterval(tick, 1000);
  const flushTimer = setInterval(() => runFlush(), config.flushSec * 1000);
  const refreshTimer = setInterval(() => {
    flushing = flushing
      .then(() => refreshMeters())
      .catch((error) => {
        if (error instanceof FatalError) {
          fatal = error;
          shutdown(1);
        } else {
          log(`[${timeLabel()}] meter refresh failed: ${error.message}`);
        }
      });
  }, config.meterRefreshSec * 1000);

  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });

  async function shutdown(exitCode = 0) {
    if (stopping) return;
    stopping = true;
    clearInterval(tickTimer);
    clearInterval(flushTimer);
    clearInterval(refreshTimer);
    if (exitCode === 0) {
      log(`\n[${timeLabel()}] Stopping — uploading ${queue.length} pending readings…`);
      await Promise.race([
        flushing.then(() => flush({ final: true })).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    }
    if (fatal) log(`\n${fatal.message}`);
    printSummary();
    await Promise.race([
      logAudit({
        action: "SIMULATOR_STOP",
        resourceType: "Simulator",
        description: `Reading simulator stopped after ${((Date.now() - startedAt) / 60_000).toFixed(1)} min: ` +
          `${totals.accepted} readings accepted, ${totals.rejected} rejected`,
        result: fatal ? "FAILURE" : "SUCCESS",
        metadata: {
          minutes: Number(((Date.now() - startedAt) / 60_000).toFixed(1)),
          accepted: totals.accepted,
          rejected: totals.rejected,
          spikes: totals.spikes,
          gaps: totals.gaps,
          outages: totals.outages,
          error: fatal?.message ?? null,
        },
      }),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
    resolveDone(exitCode);
  }

  const onSignal = () => {
    if (stopping) {
      log("Forced exit.");
      process.exit(130);
    }
    shutdown(0);
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  const exitCode = await done;
  process.off("SIGINT", onSignal);
  process.off("SIGTERM", onSignal);
  return exitCode;
}

async function main() {
  let parsed;
  try {
    parsed = parseConfig({ argv: process.argv.slice(2), env: process.env });
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  if (parsed.help) {
    console.log(formatHelp());
    return;
  }
  try {
    const exitCode = await runSimulator(parsed.config);
    process.exit(exitCode ?? 0);
  } catch (error) {
    console.error(`\n${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
