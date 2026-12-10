import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CONFIG,
  baseLoadKw,
  decideCycle,
  intervalEnergyKwh,
  loadProfile,
  localHour,
  parseConfig,
  roundReading,
  selectMeters,
} from "./reading-simulator.mjs";

/** Deterministic rng that returns the given values in order, then repeats the last. */
function sequence(...values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

test("daily load pattern is low at night with morning and evening peaks", () => {
  const night = loadProfile(3);
  const morning = loadProfile(8);
  const midday = loadProfile(13);
  const evening = loadProfile(19.5);

  assert.ok(night < 0.5, `night ${night}`);
  assert.ok(morning > midday && morning > 1.4, `morning ${morning}`);
  assert.ok(evening > morning, `evening ${evening}`);
  assert.equal(loadProfile(24), loadProfile(0));
  assert.equal(loadProfile(-1), loadProfile(23));

  let sum = 0;
  for (let minute = 0; minute < 24 * 60; minute++) sum += loadProfile(minute / 60);
  const average = sum / (24 * 60);
  assert.ok(average > 0.85 && average < 1.15, `daily average ${average}`);
});

test("localHour converts to the configured time zone", () => {
  const instant = new Date("2026-12-10T02:30:00Z");
  assert.equal(localHour(instant, "UTC"), 2.5);
  assert.equal(localHour(instant, "Asia/Kolkata"), 8); // UTC+05:30
});

test("interval energy follows the curve and stays within the noise band", () => {
  const baseKw = 0.5;
  const fromMs = Date.parse("2026-12-10T13:30:00Z"); // 19:00 IST, evening peak
  const toMs = fromMs + 20_000;
  const expected = baseKw * loadProfile(19 + 10 / 3600) * (20 / 3600);

  const low = intervalEnergyKwh({ baseKw, fromMs, toMs, timeZone: "Asia/Kolkata", noise: 0.08, rng: () => 0 });
  const high = intervalEnergyKwh({ baseKw, fromMs, toMs, timeZone: "Asia/Kolkata", noise: 0.08, rng: () => 0.999999 });

  assert.ok(Math.abs(low - expected * 0.92) < 1e-9);
  assert.ok(Math.abs(high - expected * 1.08) < 1e-6);
  assert.equal(
    intervalEnergyKwh({ baseKw, fromMs, toMs: fromMs, timeZone: "UTC", noise: 0.08, rng: () => 0.5 }),
    0,
  );
});

test("short readings stay visible at the stored 4-decimal resolution", () => {
  const fromMs = Date.parse("2026-12-09T21:30:00Z"); // 03:00 IST, overnight minimum
  const kwh = intervalEnergyKwh({
    baseKw: 0.35,
    fromMs,
    toMs: fromMs + 10_000,
    timeZone: "Asia/Kolkata",
    noise: 0.08,
    rng: () => 0,
  });
  assert.ok(roundReading(kwh) > 0, `overnight 10s reading rounds to ${roundReading(kwh)}`);
});

test("base load is stable per meter and scaled by tariff", () => {
  const residential = baseLoadKw({ id: 7, tariffCategory: "Residential-A" });
  assert.equal(residential, baseLoadKw({ id: 7, tariffCategory: "Residential-A" }));
  assert.ok(residential >= 0.35 && residential <= 0.65);
  assert.ok(Math.abs(baseLoadKw({ id: 7, tariffCategory: "Commercial-Lite" }) - residential * 3) < 1e-12);
  assert.ok(Math.abs(baseLoadKw({ id: 7, tariffCategory: "EV-Home" }) - residential * 1.6) < 1e-12);
});

test("decideCycle produces outages, gaps, spikes and normal readings", () => {
  const config = { outageProbability: 0.01, gapProbability: 0.03, spikeProbability: 0.02 };
  assert.deepEqual(decideCycle(sequence(0.005), config), { kind: "outage" });
  assert.deepEqual(decideCycle(sequence(0.5, 0.01), config), { kind: "gap" });
  assert.deepEqual(decideCycle(sequence(0.5, 0.5, 0.01), config), { kind: "reading", spike: true });
  assert.deepEqual(decideCycle(sequence(0.5, 0.5, 0.5), config), { kind: "reading", spike: false });
});

test("selectMeters skips inactive meters and applies zone/meter filters", () => {
  const meters = [
    { id: 1, meterNumber: "MTR-1001", zoneId: 1, status: "Active" },
    { id: 2, meterNumber: "MTR-1002", zoneId: 1, status: "Deactivated" },
    { id: 3, meterNumber: "MTR-1003", zoneId: 2, status: "Active" },
    { id: 4, meterNumber: "MTR-1004", zoneId: 3, status: "Active" },
  ];

  const all = selectMeters(meters, { zones: [], meters: [] });
  assert.deepEqual(all.selected.map((m) => m.id), [1, 3, 4]);
  assert.deepEqual(all.inactive.map((m) => m.id), [2]);

  const zones = selectMeters(meters, { zones: ["1", "2"], meters: [] });
  assert.deepEqual(zones.selected.map((m) => m.id), [1, 3]);

  const byNumberOrId = selectMeters(meters, { zones: [], meters: ["mtr-1003", "4", "2"] });
  assert.deepEqual(byNumberOrId.selected.map((m) => m.id), [3, 4]);
  assert.deepEqual(byNumberOrId.inactive.map((m) => m.id), [2]);
});

test("parseConfig layers defaults, --fast, env vars and CLI flags", () => {
  assert.deepEqual(parseConfig().config, { ...DEFAULT_CONFIG });

  const fast = parseConfig({ argv: ["--fast"] }).config;
  assert.equal(fast.intervalMinSec, 2);
  assert.equal(fast.intervalMaxSec, 5);

  const layered = parseConfig({
    argv: ["--fast", "--interval-max=8", "--zones", "1,3", "--verbose"],
    env: { SIM_INTERVAL_MIN_SEC: "4", SIM_INTERVAL_MAX_SEC: "6", SIM_API_URL: "http://host:5010/api/" },
  }).config;
  assert.equal(layered.intervalMinSec, 4);
  assert.equal(layered.intervalMaxSec, 8);
  assert.deepEqual(layered.zones, ["1", "3"]);
  assert.equal(layered.verbose, true);
  assert.equal(layered.apiUrl, "http://host:5010/api");

  assert.equal(parseConfig({ argv: ["--help"] }).help, true);
});

test("parseConfig rejects invalid settings", () => {
  assert.throws(() => parseConfig({ argv: ["--interval-min=30", "--interval-max=10"] }), /intervalMaxSec/);
  assert.throws(() => parseConfig({ argv: ["--spike-probability=2"] }), /spikeProbability/);
  assert.throws(() => parseConfig({ argv: ["--gap-probability=abc"] }), /not a number/);
  assert.throws(() => parseConfig({ argv: ["--timezone=Mars/Base"] }), /timeZone/);
  assert.throws(() => parseConfig({ argv: ["--bogus=1"] }), /Unknown option/);
});
