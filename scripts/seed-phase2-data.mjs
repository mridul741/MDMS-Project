import { readFileSync, writeFileSync } from "node:fs";
import bcrypt from "bcryptjs";

const DEFAULT_DEMO_PASSWORD = "Password@123";
const PASSWORD_SALT_ROUNDS = 10;

const ZONE_COORDINATES = {
  Z001: { latitude: 12.9141, longitude: 74.856 },
  Z002: { latitude: 13.3409, longitude: 74.7421 },
  Z003: { latitude: 13.0108, longitude: 74.7943 },
  Z004: { latitude: 13.0914, longitude: 74.7937 },
};

const databaseUrl = new URL("../db.json", import.meta.url);
const db = JSON.parse(readFileSync(databaseUrl, "utf8"));

const passwordHash = bcrypt.hashSync(DEFAULT_DEMO_PASSWORD, PASSWORD_SALT_ROUNDS);

// 1. Extend zones with latitude and longitude, and sync meterCount
const zones = (db.zones ?? []).map((zone) => {
  const coords = ZONE_COORDINATES[zone.id] ?? { latitude: 13.0, longitude: 74.8 };
  const meterCount = (db.meters ?? []).filter((m) => m.zoneId === zone.id).length;
  return {
    ...zone,
    latitude: zone.latitude ?? coords.latitude,
    longitude: zone.longitude ?? coords.longitude,
    meterCount,
  };
});

// 2. Extend endUsers with passwordHash, deactivatedAt, phone, address, notificationPreferences
const endUsers = (db.endUsers ?? []).map((user, index) => {
  const isActive = user.status === "Active";
  const zoneName = zones.find((z) => z.id === user.zoneId)?.name ?? "Mangalore";
  return {
    ...user,
    phone: user.phone || `+91 98450 ${String(10000 + index * 37).slice(-5)}`,
    address: user.address || `${12 + index}, ${zoneName}, Karnataka`,
    passwordHash,
    deactivatedAt: isActive
      ? null
      : user.deactivatedAt || `2026-08-${String((index % 20) + 1).padStart(2, "0")}T10:00:00`,
    notificationPreferences: user.notificationPreferences ?? {
      email: true,
      sms: index % 2 === 0,
      billReminders: true,
      consumptionAlerts: true,
    },
  };
});

// 3. Extend zoneAdmins with passwordHash, deactivatedAt, notificationPreferences
const zoneAdmins = (db.zoneAdmins ?? []).map((admin, index) => {
  const isActive = admin.status === "Active";
  return {
    ...admin,
    passwordHash,
    deactivatedAt: isActive
      ? null
      : admin.deactivatedAt || `2026-06-${String(10 + index).padStart(2, "0")}T09:00:00`,
    notificationPreferences: admin.notificationPreferences ?? {
      email: true,
      sms: false,
    },
  };
});

// 4. Create enterpriseAdmins collection
const enterpriseAdmins = [
  {
    id: "EA001",
    name: "Enterprise Admin",
    email: "admin@mdms.com",
    role: "enterprise",
    status: "Active",
    passwordHash,
    createdAt: "2024-01-01T08:00:00",
    deactivatedAt: null,
    notificationPreferences: {
      email: true,
      sms: false,
    },
  },
  {
    id: "EA002",
    name: "Former Enterprise Admin",
    email: "former.admin@mdms.com",
    role: "enterprise",
    status: "Inactive",
    passwordHash,
    createdAt: "2024-01-01T08:00:00",
    deactivatedAt: "2026-05-15T12:00:00",
    notificationPreferences: {
      email: false,
      sms: false,
    },
  },
];

// 5. Expand hourlyReadings across 92 days (2026-09-01 .. 2026-12-01) for 2 meters per zone
const selectedMeters = [];
for (const zone of zones) {
  const zoneMeters = (db.meters ?? [])
    .filter((m) => m.zoneId === zone.id && m.status === "Active")
    .slice(0, 2);
  selectedMeters.push(...zoneMeters);
}

const startDate = new Date("2026-09-01T00:00:00Z");
const totalDays = 92; // Sep 1 to Dec 1, 2026
const hourlyReadings = [];
let readingCounter = 1;

for (let meterIdx = 0; meterIdx < selectedMeters.length; meterIdx += 1) {
  const meter = selectedMeters[meterIdx];
  for (let dayOffset = 0; dayOffset < totalDays; dayOffset += 1) {
    const currentDay = new Date(startDate.getTime() + dayOffset * 86_400_000);
    const dateStr = currentDay.toISOString().slice(0, 10);
    const weekendFactor = [0, 6].includes(currentDay.getUTCDay()) ? 1.12 : 1.0;

    for (let hour = 0; hour < 24; hour += 1) {
      const hourStr = String(hour).padStart(2, "0");
      // Realistic residential/zone diurnal curve (morning & evening peaks)
      const timeFactor =
        hour >= 6 && hour <= 9
          ? 1.35
          : hour >= 18 && hour <= 22
            ? 1.65
            : hour >= 0 && hour <= 4
              ? 0.55
              : 1.0;
      const base = 0.25 + ((meterIdx % 4) * 0.06);
      const variation = (((meterIdx * 17 + dayOffset * 13 + hour * 7) % 19) / 100);
      const units = Number((base * timeFactor * weekendFactor + variation).toFixed(3));

      hourlyReadings.push({
        id: `HR${String(readingCounter).padStart(5, "0")}`,
        customerId: meter.endUserId,
        meterId: meter.id,
        zoneId: meter.zoneId,
        timestamp: `${dateStr}T${hourStr}:00:00`,
        units,
      });
      readingCounter += 1;
    }
  }
}

// 6. Seed zoneSettings (1 per zone)
const zoneSettings = zones.map((zone, idx) => ({
  id: `ZS-${zone.id}`,
  zoneId: zone.id,
  highConsumption: 300 + idx * 25,
  lowConsumption: 10 + idx * 2,
  readingFrequencyMinutes: 60,
  inactiveMeterHours: 24,
  notifications: {
    email: true,
    sms: idx % 2 === 0,
    inApp: true,
  },
}));

// 7. Ensure notifications cover end-user, zone, and enterprise recipients with read: false/true
const baseEndUserNotifications = (db.notifications ?? []).filter(
  (n) => !String(n.id).startsWith("NTF-P2-"),
);

const phase2Notifications = [
  {
    id: "NTF-P2-EU1",
    userId: "EU001",
    role: "end-user",
    zoneId: "Z001",
    title: "Bill due reminder",
    message: "Your November 2026 electricity bill is ready for review.",
    type: "Billing",
    read: false,
    createdAt: "2026-12-01T08:00:00",
  },
  {
    id: "NTF-P2-EU2",
    userId: "EU001",
    role: "end-user",
    zoneId: "Z001",
    title: "Smart meter synced",
    message: "Meter MNG1001 hourly readings synced successfully.",
    type: "Meter",
    read: true,
    createdAt: "2026-11-30T18:30:00",
  },
  {
    id: "NTF-P2-ZA1",
    userId: "ZA001",
    role: "zone",
    zoneId: "Z001",
    title: "Critical voltage alert in Mangalore",
    message: "Meter MNG1001 reported abnormal voltage above threshold.",
    type: "Alert",
    read: false,
    createdAt: "2026-12-01T09:15:00",
  },
  {
    id: "NTF-P2-ZA2",
    userId: "ZA001",
    role: "zone",
    zoneId: "Z001",
    title: "Monthly zone summary ready",
    message: "Mangalore Zone November consumption report is available.",
    type: "Report",
    read: true,
    createdAt: "2026-11-30T17:00:00",
  },
  {
    id: "NTF-P2-ZA3",
    userId: "ZA002",
    role: "zone",
    zoneId: "Z002",
    title: "Meter communication warning",
    message: "Meter UDP2001 delayed telemetry in Udupi Zone.",
    type: "Alert",
    read: false,
    createdAt: "2026-12-01T07:45:00",
  },
  {
    id: "NTF-P2-EA1",
    userId: "EA001",
    role: "enterprise",
    zoneId: "Z001",
    title: "Enterprise audit check",
    message: "30 audit events recorded across all zones in November.",
    type: "Security",
    read: false,
    createdAt: "2026-12-01T09:00:00",
  },
  {
    id: "NTF-P2-EA2",
    userId: "EA001",
    role: "enterprise",
    zoneId: "Z003",
    title: "Zone admin status notice",
    message: "Surathkal Zone administrator account is currently inactive.",
    type: "System",
    read: true,
    createdAt: "2026-11-29T14:20:00",
  },
];

const notifications = [
  ...baseEndUserNotifications.map((n) => ({
    ...n,
    role: n.role ?? "end-user",
  })),
  ...phase2Notifications,
];

const nextDb = {
  ...db,
  zones,
  endUsers,
  zoneAdmins,
  enterpriseAdmins,
  hourlyReadings,
  zoneSettings,
  notifications,
  passwordResetTokens: [],
  mails: [],
};

writeFileSync(databaseUrl, `${JSON.stringify(nextDb, null, 2)}\n`, "utf8");

console.log("Phase 2 seed complete:");
console.log(`- Zones: ${zones.length} (with latitude & longitude)`);
console.log(`- End Users: ${endUsers.length} (demo password: ${DEFAULT_DEMO_PASSWORD})`);
console.log(`- Zone Admins: ${zoneAdmins.length} (demo password: ${DEFAULT_DEMO_PASSWORD})`);
console.log(`- Enterprise Admins: ${enterpriseAdmins.length} (demo password: ${DEFAULT_DEMO_PASSWORD})`);
console.log(`- Hourly Readings: ${hourlyReadings.length} (${totalDays} days x ${selectedMeters.length} meters)`);
console.log(`- Zone Settings: ${zoneSettings.length}`);
console.log(`- Notifications: ${notifications.length}`);
console.log("- Demo accounts:");
console.log("  * End-user (Active):     aarav@gmail.com / Password@123 (Z001)");
console.log("  * End-user (Inactive):   vikram.rao9@example.com / Password@123");
console.log("  * Zone Admin (Active):   admin1@mdms.com / Password@123 (Z001 Mangalore)");
console.log("  * Zone Admin (Active):   admin2@mdms.com / Password@123 (Z002 Udupi)");
console.log("  * Zone Admin (Inactive): admin3@mdms.com / Password@123 (Z003 Surathkal)");
console.log("  * Enterprise (Active):   admin@mdms.com / Password@123");
