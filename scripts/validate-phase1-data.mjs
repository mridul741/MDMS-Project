import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const database = JSON.parse(await readFile(new URL("../db.json", import.meta.url), "utf8"));
const requiredCollections = [
  "zones",
  "zoneSettings",
  "endUsers",
  "zoneAdmins",
  "meters",
  "bills",
  "billDays",
  "hourlyReadings",
  "zoneConsumption",
  "alerts",
  "notifications",
  "auditLogs",
];

for (const name of requiredCollections) {
  assert.ok(Array.isArray(database[name]), `db.json must contain the "${name}" array.`);
}

function assertUniqueIds(collectionName) {
  const records = database[collectionName];
  const ids = records.map((record) => record.id);
  assert.equal(new Set(ids).size, ids.length, `${collectionName} IDs must be unique.`);
}

for (const name of requiredCollections) assertUniqueIds(name);

const zonesById = new Map(database.zones.map((zone) => [zone.id, zone]));
const usersById = new Map(database.endUsers.map((user) => [user.id, user]));
const metersById = new Map(database.meters.map((meter) => [meter.id, meter]));
const adminsByZone = new Map();
const metersByCustomer = new Map();
const billsByCustomer = new Map();

const seededZoneIds = ["Z001", "Z002", "Z003", "Z004"];
assert.ok(database.zones.length >= seededZoneIds.length,
  "Phase 1 requires its four seeded zones.");
for (const zoneId of seededZoneIds) {
  assert.ok(zonesById.has(zoneId), `Phase 1 seeded zone ${zoneId} must remain present.`);
}
assert.equal(
  database.zones.find((zone) => zone.name === "Mangalore")?.id,
  "Z001",
  "The Mangalore demo workspace must use zone ID Z001.",
);

for (const admin of database.zoneAdmins) {
  assert.ok(zonesById.has(admin.zoneId), `Admin ${admin.id} references unknown zone ${admin.zoneId}.`);
  adminsByZone.set(admin.zoneId, (adminsByZone.get(admin.zoneId) ?? 0) + 1);
}

for (const zone of database.zones) {
  if (seededZoneIds.includes(zone.id)) {
    assert.equal(
      database.endUsers.filter((user) => user.zoneId === zone.id).length,
      12,
      `Seeded zone ${zone.id} must have 12 end users.`,
    );
  }
  assert.equal(adminsByZone.get(zone.id), 1, `Zone ${zone.id} must have exactly one admin.`);
  const admin = database.zoneAdmins.find((record) => record.zoneId === zone.id);
  assert.equal(zone.admin, admin.name, `Zone ${zone.id} admin name must match its admin record.`);
  assert.equal(
    zone.meterCount,
    database.meters.filter((meter) => meter.zoneId === zone.id).length,
    `Zone ${zone.id} meter count must match its meter records.`,
  );
}

assert.equal(database.zoneSettings.length, database.zones.length,
  "Each zone must have one settings record.");
const settingsByZone = new Map();
for (const settings of database.zoneSettings) {
  assert.ok(zonesById.has(settings.zoneId),
    `Settings ${settings.id} reference unknown zone ${settings.zoneId}.`);
  assert.ok(!settingsByZone.has(settings.zoneId),
    `Zone ${settings.zoneId} must have only one settings record.`);
  settingsByZone.set(settings.zoneId, settings);
  for (const field of [
    "highConsumption",
    "lowConsumption",
    "readingFrequencyMinutes",
    "inactiveMeterHours",
  ]) {
    assert.ok(Number.isFinite(settings[field]) && settings[field] > 0,
      `Settings ${settings.id} must have a positive ${field} value.`);
  }
  assert.ok(settings.lowConsumption < settings.highConsumption,
    `Settings ${settings.id} low consumption must be below its high threshold.`);
  for (const channel of ["email", "sms", "inApp"]) {
    assert.equal(typeof settings.notifications?.[channel], "boolean",
      `Settings ${settings.id} must define a boolean ${channel} preference.`);
  }
}
for (const zone of database.zones) {
  assert.ok(settingsByZone.has(zone.id), `Zone ${zone.id} must have settings.`);
}

for (const user of database.endUsers) {
  assert.ok(zonesById.has(user.zoneId), `End user ${user.id} references unknown zone ${user.zoneId}.`);
}

for (const meter of database.meters) {
  const user = usersById.get(meter.endUserId);
  assert.ok(user, `Meter ${meter.id} references unknown end user ${meter.endUserId}.`);
  assert.ok(zonesById.has(meter.zoneId), `Meter ${meter.id} references unknown zone ${meter.zoneId}.`);
  assert.equal(meter.zoneId, user.zoneId, `Meter ${meter.id} and its customer must belong to the same zone.`);
  metersByCustomer.set(meter.endUserId, [...(metersByCustomer.get(meter.endUserId) ?? []), meter]);
}

assert.equal(new Set(database.meters.map((meter) => meter.meterNumber)).size, database.meters.length,
  "Meter numbers must be unique.");

for (const bill of database.bills) {
  const user = usersById.get(bill.customerId);
  const meter = metersById.get(bill.meterId);
  assert.ok(user, `Bill ${bill.id} references unknown customer ${bill.customerId}.`);
  assert.ok(meter, `Bill ${bill.id} references unknown meter ${bill.meterId}.`);
  assert.equal(bill.zoneId, user.zoneId, `Bill ${bill.id} and customer must belong to the same zone.`);
  assert.equal(bill.zoneId, meter.zoneId, `Bill ${bill.id} and meter must belong to the same zone.`);
  assert.equal(bill.billingStartDate.slice(0, 7), bill.billingPeriod,
    `Bill ${bill.id} start date must match its billing period.`);
  assert.equal(bill.billingEndDate.slice(0, 7), bill.billingPeriod,
    `Bill ${bill.id} end date must match its billing period.`);
  billsByCustomer.set(bill.customerId, [...(billsByCustomer.get(bill.customerId) ?? []), bill]);
}

for (const user of database.endUsers) {
  const bills = billsByCustomer.get(user.id) ?? [];
  const periods = [...new Set(bills.map((bill) => bill.billingPeriod))].sort();
  assert.equal(bills.length, 12, `Customer ${user.id} must have 12 bills.`);
  assert.equal(periods.length, 12, `Customer ${user.id} must have bills for 12 unique periods.`);
  assert.ok(metersByCustomer.has(user.id), `Customer ${user.id} must have at least one meter.`);
  const start = new Date(`${periods[0]}-01T00:00:00Z`);
  for (let index = 0; index < periods.length; index += 1) {
    const expected = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1))
      .toISOString()
      .slice(0, 7);
    assert.equal(periods[index], expected, `Customer ${user.id} billing periods must be consecutive.`);
  }
}

for (const reading of database.billDays) {
  const user = usersById.get(reading.customerId);
  const meter = metersById.get(reading.meterId);
  assert.ok(user, `Daily reading ${reading.id} references unknown customer ${reading.customerId}.`);
  assert.ok(meter, `Daily reading ${reading.id} references unknown meter ${reading.meterId}.`);
  assert.equal(reading.zoneId, user.zoneId, `Daily reading ${reading.id} has a mismatched customer zone.`);
  assert.equal(reading.meterId, meter.id, `Daily reading ${reading.id} has an invalid meter reference.`);
  assert.equal(reading.zoneId, meter.zoneId, `Daily reading ${reading.id} has a mismatched meter zone.`);
}

const dailyCustomerId = database.billDays[0]?.customerId;
const dailyDates = database.billDays
  .filter((reading) => reading.customerId === dailyCustomerId)
  .map((reading) => reading.date);
assert.equal(new Set(dailyDates).size, dailyDates.length, "Daily readings must have unique dates per customer.");
const dailyMonths = [...new Set(dailyDates.map((date) => date.slice(0, 7)))].sort();
assert.equal(dailyMonths.length, 12,
  "Daily readings must cover every month of a 12-month period.");
assert.equal(dailyDates.length, 365, "The sample customer must have a full year of daily readings.");
const firstDailyMonth = new Date(`${dailyMonths[0]}-01T00:00:00Z`);
for (let index = 0; index < dailyMonths.length; index += 1) {
  const expected = new Date(Date.UTC(
    firstDailyMonth.getUTCFullYear(),
    firstDailyMonth.getUTCMonth() + index,
    1,
  )).toISOString().slice(0, 7);
  assert.equal(dailyMonths[index], expected, "Daily readings must cover consecutive months.");
}

for (const reading of database.hourlyReadings) {
  const user = usersById.get(reading.customerId);
  const meter = metersById.get(reading.meterId);
  assert.ok(user, `Hourly reading ${reading.id} references unknown customer ${reading.customerId}.`);
  assert.ok(meter, `Hourly reading ${reading.id} references unknown meter ${reading.meterId}.`);
  assert.equal(reading.zoneId, user.zoneId, `Hourly reading ${reading.id} has a mismatched customer zone.`);
  assert.equal(reading.zoneId, meter.zoneId, `Hourly reading ${reading.id} has a mismatched meter zone.`);
}

const hourlySample = database.hourlyReadings[0];
assert.ok(hourlySample, "At least one hourly reading is required.");
const sampleDay = hourlySample.timestamp.slice(0, 10);
const sampleHours = database.hourlyReadings
  .filter((reading) =>
    reading.customerId === hourlySample.customerId &&
    reading.meterId === hourlySample.meterId &&
    reading.timestamp.slice(0, 10) === sampleDay)
  .map((reading) => reading.timestamp.slice(11, 13));
assert.equal(new Set(sampleHours).size, 24, "Hourly readings must cover 24 unique hours for one customer and day.");

for (const collectionName of ["alerts", "zoneConsumption"]) {
  for (const record of database[collectionName]) {
    assert.ok(zonesById.has(record.zoneId), `${collectionName} record ${record.id} references an unknown zone.`);
  }
}

for (const alert of database.alerts) {
  const meter = metersById.get(alert.meterId);
  assert.ok(meter, `Alert ${alert.id} references unknown meter ${alert.meterId}.`);
  assert.equal(alert.zoneId, meter.zoneId, `Alert ${alert.id} and meter must belong to the same zone.`);
}

for (const notification of database.notifications) {
  const user = usersById.get(notification.userId);
  assert.ok(user,
    `Notification ${notification.id} references unknown user ${notification.userId}.`);
  assert.ok(zonesById.has(notification.zoneId),
    `Notification ${notification.id} references unknown zone ${notification.zoneId}.`);
  assert.equal(notification.zoneId, user.zoneId,
    `Notification ${notification.id} and customer must belong to the same zone.`);
}

assert.ok(database.alerts.length >= 20, "Phase 1 requires at least 20 alerts.");
assert.ok(database.notifications.length >= 15, "Phase 1 requires at least 15 notifications.");
assert.ok(database.auditLogs.length >= 30, "Phase 1 requires at least 30 audit log entries.");

console.log(
  `Phase 1 data validated: ${database.zones.length} zones, ${database.endUsers.length} customers, ` +
  `${database.meters.length} meters, ${database.bills.length} bills, ` +
  `${database.billDays.length} daily readings, ${database.hourlyReadings.length} hourly readings, ` +
  `${database.alerts.length} alerts, ${database.notifications.length} notifications, ` +
  `${database.auditLogs.length} audit logs.`,
);
