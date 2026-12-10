import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { startPoller } from "../src/shared/utils/poller.ts";
import {
  incrementalFrom,
  liveWindowStart,
  mergeHourly,
  startOfHour,
} from "../src/shared/utils/liveReadings.ts";
import {
  aggregateDayHourly,
  aggregateWeekDaily,
  getLatestReadingDate,
  todayUtcDate,
} from "../src/shared/utils/readingCharts.ts";
import {
  formatAge,
  formatDate,
  formatDateTime,
  formatTime,
  todayInTimeZone,
  toDisplayLocale,
} from "../src/shared/utils/dateTimeFormat.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Lets pending promise callbacks run (setImmediate is not faked). */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeVisibility(hidden = false) {
  const listeners = new Set();
  return {
    hidden,
    isHidden() {
      return this.hidden;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(nextHidden) {
      this.hidden = nextHidden;
      for (const listener of listeners) listener();
    },
    get listenerCount() {
      return listeners.size;
    },
  };
}

beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
afterEach(() => mock.timers.reset());

// ---------------------------------------------------------------------------
// Poller
// ---------------------------------------------------------------------------

test("poller fetches immediately, then waits for each request before scheduling the next", async () => {
  const calls = [];
  const successes = [];
  const { stop } = startPoller({
    intervalMs: 10_000,
    visibility: fakeVisibility(),
    fetch: (context) => {
      const pending = deferred();
      calls.push({ context, pending });
      return pending.promise;
    },
    onSuccess: (data) => successes.push(data),
    onError: () => assert.fail("unexpected error"),
  });

  assert.equal(calls.length, 1, "polls on start");

  // A slow request: no second request may start while the first is in flight.
  mock.timers.tick(45_000);
  await settle();
  assert.equal(calls.length, 1, "no overlapping request");

  calls[0].pending.resolve("first");
  await settle();
  assert.deepEqual(successes, ["first"]);

  mock.timers.tick(9_999);
  await settle();
  assert.equal(calls.length, 1, "waits the full interval after completion");
  mock.timers.tick(1);
  await settle();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].context.previous, "first", "passes the previous result");

  stop();
});

test("poller pauses while the tab is hidden and polls right away when visible", async () => {
  let count = 0;
  const visibility = fakeVisibility();
  const { stop } = startPoller({
    intervalMs: 10_000,
    visibility,
    fetch: async () => ++count,
    onSuccess: () => undefined,
    onError: () => assert.fail("unexpected error"),
  });
  await settle();
  assert.equal(count, 1);

  visibility.set(true);
  mock.timers.tick(60_000);
  await settle();
  assert.equal(count, 1, "no polling while hidden");

  visibility.set(false);
  await settle();
  assert.equal(count, 2, "polls immediately on becoming visible");

  mock.timers.tick(10_000);
  await settle();
  assert.equal(count, 3, "resumes the normal interval");

  stop();
  assert.equal(visibility.listenerCount, 0, "removes the visibility listener");
});

test("stopping aborts the in-flight request and prevents further polls", async () => {
  let signal;
  let count = 0;
  const pending = deferred();
  const successes = [];
  const { stop } = startPoller({
    intervalMs: 10_000,
    visibility: fakeVisibility(),
    fetch: (context) => {
      count++;
      signal = context.signal;
      return pending.promise;
    },
    onSuccess: (data) => successes.push(data),
    onError: () => assert.fail("abort must not be reported"),
  });

  stop();
  assert.equal(signal.aborted, true);

  pending.resolve("late");
  await settle();
  mock.timers.tick(60_000);
  await settle();
  assert.deepEqual(successes, [], "late results are ignored");
  assert.equal(count, 1, "no polls after stop");
});

test("poller reports errors, keeps polling, and ignores abort errors", async () => {
  const errors = [];
  const successes = [];
  const results = [
    () => Promise.reject(new Error("network down")),
    () => Promise.reject(Object.assign(new Error("canceled"), { name: "CanceledError" })),
    () => Promise.resolve("recovered"),
  ];
  let index = 0;
  const { stop } = startPoller({
    intervalMs: 10_000,
    visibility: fakeVisibility(),
    fetch: () => results[index++](),
    onSuccess: (data) => successes.push(data),
    onError: (error) => errors.push(error.message),
  });

  await settle();
  assert.deepEqual(errors, ["network down"]);
  mock.timers.tick(10_000);
  await settle();
  assert.deepEqual(errors, ["network down"], "abort errors are not surfaced");
  mock.timers.tick(10_000);
  await settle();
  assert.deepEqual(successes, ["recovered"]);
  stop();
});

test("pollNow refreshes immediately and queues behind an in-flight request", async () => {
  const calls = [];
  const { stop, pollNow } = startPoller({
    intervalMs: 10_000,
    visibility: fakeVisibility(),
    fetch: () => {
      const pending = deferred();
      calls.push(pending);
      return pending.promise;
    },
    onSuccess: () => undefined,
    onError: () => assert.fail("unexpected error"),
  });
  assert.equal(calls.length, 1);

  pollNow(); // first request still running: must not start a second one yet
  await settle();
  assert.equal(calls.length, 1, "no overlap");

  calls[0].resolve("a");
  await settle();
  assert.equal(calls.length, 2, "queued poll runs as soon as the first settles, not after 10 s");

  calls[1].resolve("b");
  await settle();
  pollNow();
  await settle();
  assert.equal(calls.length, 3, "idle pollNow fires right away");

  stop();
});

// ---------------------------------------------------------------------------
// Live window + incremental merge
// ---------------------------------------------------------------------------

test("live window starts at the beginning of yesterday (UTC)", () => {
  const now = Date.parse("2026-12-10T15:42:10Z");
  assert.equal(new Date(liveWindowStart(now)).toISOString(), "2026-12-09T00:00:00.000Z");
  assert.equal(new Date(startOfHour(now)).toISOString(), "2026-12-10T15:00:00.000Z");
});

test("incremental polls re-fetch the previous hour just after an hour boundary", () => {
  const windowStart = Date.parse("2026-12-09T00:00:00Z");
  assert.equal(
    new Date(incrementalFrom(Date.parse("2026-12-10T15:42:00Z"), windowStart)).toISOString(),
    "2026-12-10T15:00:00.000Z",
  );
  assert.equal(
    new Date(incrementalFrom(Date.parse("2026-12-10T15:02:00Z"), windowStart)).toISOString(),
    "2026-12-10T14:00:00.000Z",
  );
  assert.equal(incrementalFrom(Date.parse("2026-12-09T00:01:00Z"), windowStart), windowStart);
});

test("mergeHourly replaces refreshed hours and drops buckets outside the window", () => {
  const row = (id, timestamp, units) => ({ id, customerId: "", meterId: "", zoneId: "1", timestamp, units });
  const previous = [
    row("old", "2026-12-08T23:00:00Z", 9),
    row("a", "2026-12-10T13:00:00Z", 1),
    row("b", "2026-12-10T14:00:00Z", 2),
    row("c", "2026-12-10T15:00:00Z", 0.5),
  ];
  const fresh = [row("b", "2026-12-10T14:00:00Z", 2.4), row("c", "2026-12-10T15:00:00Z", 0.9)];
  const merged = mergeHourly(
    previous,
    fresh,
    Date.parse("2026-12-10T14:00:00Z"),
    Date.parse("2026-12-09T00:00:00Z"),
  );
  assert.deepEqual(
    merged.map((r) => [r.id, r.units]),
    [["a", 1], ["b", 2.4], ["c", 0.9]],
  );
});

// ---------------------------------------------------------------------------
// Charts: live "today" and no future data
// ---------------------------------------------------------------------------

test("charts use live hourly data for today and ignore future daily records", () => {
  const today = todayUtcDate();
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
  const daily = [
    { id: "d1", customerId: "6", meterId: "1", zoneId: "1", date: yesterday, units: 11 },
    { id: "d2", customerId: "6", meterId: "1", zoneId: "1", date: today, units: 99 },
    { id: "d3", customerId: "6", meterId: "1", zoneId: "1", date: tomorrow, units: 99 },
  ];
  const hourly = [
    { id: "h1", customerId: "6", meterId: "1", zoneId: "1", timestamp: `${today}T08:00:00Z`, units: 1.5 },
    { id: "h2", customerId: "6", meterId: "1", zoneId: "1", timestamp: `${today}T09:00:00Z`, units: 0.75 },
  ];

  assert.equal(getLatestReadingDate(hourly, daily, today), today, "anchor never lands in the future");

  const week = aggregateWeekDaily(hourly, daily, today);
  assert.equal(week.at(-1).key, today);
  assert.equal(week.at(-1).units, 2.25, "today = live hourly total, not the projected daily record");
  assert.equal(week.at(-2).units, 11, "past days keep their daily record");

  const day = aggregateDayHourly(hourly, today);
  assert.equal(day.length, 24);
  assert.equal(day[8].units, 1.5);
});

// ---------------------------------------------------------------------------
// Enterprise date/time formatting
// ---------------------------------------------------------------------------

test("display locale falls back safely and formats in the enterprise time zone", () => {
  assert.deepEqual(toDisplayLocale(null), { locale: "en-IN", timeZone: "Asia/Kolkata", dateFormat: "DD MMM YYYY" });
  assert.deepEqual(
    toDisplayLocale({ timeZone: "Not/AZone", defaultLanguage: "English", dateFormat: "bogus" }),
    { locale: "en-IN", timeZone: "Asia/Kolkata", dateFormat: "DD MMM YYYY" },
  );
  assert.deepEqual(
    toDisplayLocale({ timeZone: "Europe/London", defaultLanguage: "en-GB", dateFormat: "YYYY-MM-DD" }),
    { locale: "en-GB", timeZone: "Europe/London", dateFormat: "YYYY-MM-DD" },
  );

  const instant = new Date("2026-12-10T14:30:05Z");
  const ist = formatDateTime(instant, { locale: "en-IN", timeZone: "Asia/Kolkata" });
  assert.match(ist, /10 Dec 2026/);
  assert.match(ist, /8:00:05/);
  assert.match(formatTime(instant, { locale: "en-GB", timeZone: "UTC" }), /14:30:05/);
  assert.equal(formatDateTime("not a date", { locale: "en-IN", timeZone: "UTC" }), "—");
});

test("dates follow the enterprise date format in the enterprise time zone", () => {
  // 31 Dec 2026 20:00 UTC is already 1 Jan 2027 in India.
  const instant = new Date("2026-12-31T20:00:00Z");
  const ist = (dateFormat) => ({ locale: "en-IN", timeZone: "Asia/Kolkata", dateFormat });
  assert.equal(formatDate(instant, ist("DD MMM YYYY")), "01 Jan 2027");
  assert.equal(formatDate(instant, ist("DD/MM/YYYY")), "01/01/2027");
  assert.equal(formatDate(instant, ist("MM/DD/YYYY")), "01/01/2027");
  assert.equal(formatDate(instant, ist("YYYY-MM-DD")), "2027-01-01");
  assert.equal(formatDate(new Date("2026-03-05T10:00:00Z"), ist("MM/DD/YYYY")), "03/05/2026");
  assert.match(formatDateTime(instant, ist("YYYY-MM-DD")), /^2027-01-01, 1:30:00/);
  assert.equal(todayInTimeZone("Asia/Kolkata", instant), "2027-01-01");
  assert.equal(todayInTimeZone("UTC", instant), "2026-12-31");
});

test("formatAge describes how old a reading is", () => {
  const now = Date.parse("2026-12-10T15:00:00Z");
  assert.equal(formatAge(now - 2_000, now), "just now");
  assert.equal(formatAge(now - 42_000, now), "42 s ago");
  assert.equal(formatAge(now - 7 * 60_000, now), "7 min ago");
  assert.equal(formatAge(now - 3 * HOUR, now), "3 h ago");
});
