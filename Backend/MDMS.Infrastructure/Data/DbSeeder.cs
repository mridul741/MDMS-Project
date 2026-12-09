using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Data;

/// <summary>
/// Idempotent development data seeder for MDMS Phase 1 &amp; Phase 2 Identity.
/// Safe to execute repeatedly without duplicating or destroying existing records.
/// </summary>
public static class DbSeeder
{
    public static async Task SeedAsync(MdmsDbContext db, CancellationToken cancellationToken = default)
    {
        await SeedHistoricalDemoPaymentsAsync(db, cancellationToken);

        if (await db.Zones.AnyAsync(cancellationToken))
        {
            await BackfillZoneCoordinatesAsync(db, cancellationToken);
            return;
        }

        var nowUtc = new DateTime(2026, 12, 2, 6, 0, 0, DateTimeKind.Utc);
        var rng = new Random(42);

        // 1. Enterprise Admin
        var enterpriseAdmin = new User
        {
            Name = "Aarav Mehta",
            Email = "enterprise.admin@mdms.local",
            Phone = "+91-98100-10000",
            Role = UserRole.EnterpriseAdmin,
            ZoneId = null,
            Status = EntityStatus.Active,
            CreatedAtUtc = nowUtc.AddMonths(-18)
        };
        db.Users.Add(enterpriseAdmin);
        await db.SaveChangesAsync(cancellationToken);

        // 2. Zones (4 zones)
        var zones = new List<Zone>
        {
            new()
            {
                Code = "ZN-001",
                Name = "North Metro",
                Location = "Delhi NCR North",
                Pincode = "110001",
                Description = "High-density residential and commercial distribution zone.",
                Status = EntityStatus.Active
            },
            new()
            {
                Code = "ZN-002",
                Name = "South Industrial",
                Location = "Bengaluru South",
                Pincode = "560001",
                Description = "Industrial estates and commercial tech corridors.",
                Status = EntityStatus.Active
            },
            new()
            {
                Code = "ZN-003",
                Name = "East Residential",
                Location = "Kolkata East",
                Pincode = "700001",
                Description = "Suburban residential feeders and smart-grid pilot.",
                Status = EntityStatus.Active
            },
            new()
            {
                Code = "ZN-004",
                Name = "West Tech Park",
                Location = "Pune West",
                Pincode = "411001",
                Description = "IT campuses, apartments, and mixed-use feeders.",
                Status = EntityStatus.Active
            }
        };
        db.Zones.AddRange(zones);
        await db.SaveChangesAsync(cancellationToken);

        // 3. Zone Admins (1 per zone) & Zone Settings
        var zoneAdminNames = new[]
        {
            ("Priya Sharma", "zone.north@mdms.local", "+91-98100-20001"),
            ("Rohan Nair", "zone.south@mdms.local", "+91-98100-20002"),
            ("Ananya Sen", "zone.east@mdms.local", "+91-98100-20003"),
            ("Vikram Kulkarni", "zone.west@mdms.local", "+91-98100-20004")
        };

        var zoneAdmins = new List<User>();
        for (int i = 0; i < zones.Count; i++)
        {
            var (name, email, phone) = zoneAdminNames[i];
            var admin = new User
            {
                Name = name,
                Email = email,
                Phone = phone,
                Role = UserRole.ZoneAdmin,
                ZoneId = zones[i].Id,
                Status = EntityStatus.Active,
                CreatedAtUtc = nowUtc.AddMonths(-15)
            };
            zoneAdmins.Add(admin);
        }
        db.Users.AddRange(zoneAdmins);
        await db.SaveChangesAsync(cancellationToken);

        for (int i = 0; i < zones.Count; i++)
        {
            zones[i].AssignedAdminId = zoneAdmins[i].Id;
            db.ZoneSettings.Add(new ZoneSetting
            {
                ZoneId = zones[i].Id,
                HighConsumptionThreshold = 650m + (i * 50m),
                LowConsumptionThreshold = 25m,
                AbnormalReadingFrequencyHours = 4,
                InactiveMeterDurationDays = 7,
                EmailEnabled = true,
                SmsEnabled = i % 2 == 0
            });
        }
        await db.SaveChangesAsync(cancellationToken);

        // 4. Customers (12 per zone = 48 total)
        var firstNames = new[]
        {
            "Kabir", "Neha", "Arjun", "Meera", "Siddharth", "Pooja",
            "Aditya", "Kavya", "Rahul", "Divya", "Nikhil", "Sneha"
        };
        var lastNames = new[]
        {
            "Verma", "Iyer", "Patel", "Reddy", "Joshi", "Kapoor",
            "Desai", "Menon", "Gupta", "Bhat", "Rao", "Malhotra"
        };

        var customers = new List<User>();
        int custSeq = 1;
        for (int z = 0; z < zones.Count; z++)
        {
            for (int c = 0; c < 12; c++)
            {
                var status = (c == 11 && z % 2 == 1)
                    ? EntityStatus.Deactivated
                    : EntityStatus.Active;

                customers.Add(new User
                {
                    Name = $"{firstNames[(c + z) % firstNames.Length]} {lastNames[(c + z * 2) % lastNames.Length]}",
                    Email = $"customer{custSeq:D2}@mdms.local",
                    Phone = $"+91-98200-{custSeq:D5}",
                    Role = UserRole.Customer,
                    ZoneId = zones[z].Id,
                    Status = status,
                    CreatedAtUtc = nowUtc.AddMonths(-14).AddDays(c)
                });
                custSeq++;
            }
        }
        db.Users.AddRange(customers);
        await db.SaveChangesAsync(cancellationToken);

        // User notification preferences for all users
        var allUsers = new List<User> { enterpriseAdmin };
        allUsers.AddRange(zoneAdmins);
        allUsers.AddRange(customers);
        db.UserNotificationPreferences.AddRange(allUsers.Select((u, idx) => new UserNotificationPreference
        {
            UserId = u.Id,
            EmailEnabled = true,
            SmsEnabled = idx % 3 != 0
        }));
        await db.SaveChangesAsync(cancellationToken);

        // 5. Meters (1 per customer + extra meter for first 3 customers in each zone = 60 meters)
        var tariffs = new[] { "Residential-A", "Residential-B", "Commercial-Lite", "EV-Home" };
        var meters = new List<Meter>();
        int meterSeq = 1001;

        for (int i = 0; i < customers.Count; i++)
        {
            var customer = customers[i];
            var zone = zones.First(z => z.Id == customer.ZoneId);
            int indexInZone = i % 12;
            int meterCount = indexInZone < 3 ? 2 : 1;

            for (int m = 0; m < meterCount; m++)
            {
                var meterStatus = (customer.Status == EntityStatus.Deactivated || (indexInZone == 10 && m == 0))
                    ? EntityStatus.Deactivated
                    : EntityStatus.Active;

                meters.Add(new Meter
                {
                    MeterNumber = $"MTR-{meterSeq++}",
                    OwnerId = customer.Id,
                    ZoneId = zone.Id,
                    Address = $"Plot {10 + indexInZone * 3 + m}, Sector {zIndex(zones, zone) + 1}, {zone.Location}",
                    Status = meterStatus,
                    LastReading = Math.Round(1200m + (decimal)(rng.NextDouble() * 3500), 2),
                    InstalledDate = nowUtc.AddMonths(-16).AddDays(indexInZone * 5),
                    TariffCategory = tariffs[(i + m) % tariffs.Length]
                });
            }
        }
        db.Meters.AddRange(meters);
        await db.SaveChangesAsync(cancellationToken);

        // 6. MeterReadings:
        //    - 365 daily readings for the primary meter of the first customer in each zone
        //    - 24+ hourly readings for the latest day of the first customer's primary meter
        //    - Recent 7 daily readings for all other meters
        var readings = new List<MeterReading>();
        var featuredMeterIds = zones
            .Select(z => meters.First(m => m.ZoneId == z.Id).Id)
            .ToHashSet();

        foreach (var meter in meters)
        {
            if (featuredMeterIds.Contains(meter.Id))
            {
                decimal cumulative = meter.LastReading - 365m * 11m;
                for (int d = 365; d >= 1; d--)
                {
                    var ts = nowUtc.Date.AddDays(-d).AddHours(23);
                    cumulative += Math.Round(8m + (decimal)(rng.NextDouble() * 9), 2);
                    readings.Add(new MeterReading
                    {
                        MeterId = meter.Id,
                        ReadingValue = cumulative,
                        ReadingTimestamp = DateTime.SpecifyKind(ts, DateTimeKind.Utc),
                        Source = "SmartMeter-AMI",
                        Notes = d % 30 == 0 ? "Monthly billing cycle sync" : "Scheduled daily sync"
                    });
                }

                // 24 hourly readings for today/yesterday
                for (int h = 0; h < 24; h++)
                {
                    var ts = nowUtc.Date.AddDays(-1).AddHours(h);
                    cumulative += Math.Round(0.3m + (decimal)(rng.NextDouble() * 0.9), 2);
                    readings.Add(new MeterReading
                    {
                        MeterId = meter.Id,
                        ReadingValue = cumulative,
                        ReadingTimestamp = DateTime.SpecifyKind(ts, DateTimeKind.Utc),
                        Source = "SmartMeter-AMI",
                        Notes = "Hourly interval read"
                    });
                }
                meter.LastReading = cumulative;
            }
            else
            {
                decimal cumulative = meter.LastReading - 70m;
                for (int d = 7; d >= 1; d--)
                {
                    var ts = nowUtc.Date.AddDays(-d).AddHours(23);
                    cumulative += Math.Round(7m + (decimal)(rng.NextDouble() * 8), 2);
                    readings.Add(new MeterReading
                    {
                        MeterId = meter.Id,
                        ReadingValue = cumulative,
                        ReadingTimestamp = DateTime.SpecifyKind(ts, DateTimeKind.Utc),
                        Source = "SmartMeter-AMI",
                        Notes = "Daily sync"
                    });
                }
                meter.LastReading = cumulative;
            }
        }
        db.MeterReadings.AddRange(readings);
        await db.SaveChangesAsync(cancellationToken);

        // 7. Bills (12 months per customer = 576 bills) + BillDays
        var bills = new List<Bill>();
        for (int i = 0; i < customers.Count; i++)
        {
            var customer = customers[i];
            var primaryMeter = meters.First(m => m.OwnerId == customer.Id);

            for (int mOffset = 11; mOffset >= 0; mOffset--)
            {
                var billingMonth = new DateTime(nowUtc.Year, nowUtc.Month, 1, 0, 0, 0, DateTimeKind.Utc)
                    .AddMonths(-mOffset);
                var dueDate = billingMonth.AddMonths(1).AddDays(9);

                BillStatus status;
                DateTime? paidOn = null;
                if (mOffset == 0)
                {
                    status = BillStatus.Pending;
                }
                else if (mOffset == 1 && i % 3 == 0)
                {
                    status = BillStatus.Overdue;
                }
                else
                {
                    status = BillStatus.Paid;
                    paidOn = dueDate.AddDays(-rng.Next(1, 5));
                }

                var monthlyKwh = 240m + (decimal)(rng.NextDouble() * 220);
                var totalAmount = Math.Round(monthlyKwh * 7.25m, 2);

                var bill = new Bill
                {
                    CustomerId = customer.Id,
                    MeterId = primaryMeter.Id,
                    BillingMonth = billingMonth,
                    TotalAmount = totalAmount,
                    DueDate = dueDate,
                    Status = status,
                    PaidOnDate = paidOn
                };

                // Add full daily breakdown for featured customers or recent 2 months
                if (i < 8 || mOffset < 2)
                {
                    int daysInMonth = DateTime.DaysInMonth(billingMonth.Year, billingMonth.Month);
                    decimal runningReading = 1000m + (12 - mOffset) * 280m;
                    decimal dailyBaseKwh = Math.Round(monthlyKwh / daysInMonth, 2);

                    for (int d = 1; d <= daysInMonth; d++)
                    {
                        var dayKwh = Math.Round(dailyBaseKwh * (0.8m + (decimal)(rng.NextDouble() * 0.4)), 2);
                        runningReading += dayKwh;
                        bill.BillDays.Add(new BillDay
                        {
                            Date = DateTime.SpecifyKind(new DateTime(billingMonth.Year, billingMonth.Month, d), DateTimeKind.Utc),
                            Reading = runningReading,
                            ConsumptionKwh = dayKwh,
                            Cost = Math.Round(dayKwh * 7.25m, 2)
                        });
                    }
                    bill.TotalAmount = bill.BillDays.Sum(bd => bd.Cost);
                }

                bills.Add(bill);
            }
        }
        db.Bills.AddRange(bills);
        await db.SaveChangesAsync(cancellationToken);
        await SeedHistoricalDemoPaymentsAsync(db, cancellationToken);

        // 8. Alerts (24 alerts across all zones)
        var alertTemplates = new[]
        {
            ("High Consumption Spike", "Meter exceeded zone high-consumption threshold.", "Threshold", AlertSeverity.Critical),
            ("Communication Timeout", "Meter missed scheduled interval sync.", "Connectivity", AlertSeverity.Warning),
            ("Voltage Fluctuation", "Abnormal voltage detected on feeder line.", "PowerQuality", AlertSeverity.Critical),
            ("Low Consumption Notice", "Unusually low reading pattern recorded.", "Threshold", AlertSeverity.Info),
            ("Tamper Event Flagged", "Enclosure sensor reported brief open event.", "Security", AlertSeverity.Critical),
            ("Scheduled Firmware Check", "Routine meter health check completed.", "Maintenance", AlertSeverity.Info)
        };

        var alerts = new List<Alert>();
        for (int a = 0; a < 24; a++)
        {
            var zone = zones[a % zones.Count];
            var zoneMeters = meters.Where(m => m.ZoneId == zone.Id).ToList();
            var meter = zoneMeters[a % zoneMeters.Count];
            var (title, msg, type, severity) = alertTemplates[a % alertTemplates.Length];
            var status = a % 4 == 0 ? AlertStatus.Resolved : (a % 3 == 0 ? AlertStatus.Acknowledged : AlertStatus.Open);

            alerts.Add(new Alert
            {
                ZoneId = zone.Id,
                MeterId = meter.Id,
                Title = title,
                Message = $"{msg} ({meter.MeterNumber})",
                Type = type,
                Severity = severity,
                Status = status,
                Timestamp = nowUtc.AddHours(-a * 6)
            });
        }
        db.Alerts.AddRange(alerts);

        // 9. Notifications (20 notifications for customers, mix of read/unread)
        var notifTemplates = new[]
        {
            (NotificationCategory.BillGenerated, "Monthly Bill Generated", "Your latest electricity bill is ready to view."),
            (NotificationCategory.PaymentDueSoon, "Payment Due Soon", "Your current electricity bill due date is approaching."),
            (NotificationCategory.PaymentReceived, "Payment Received", "Thank you. Your previous bill payment has been recorded."),
            (NotificationCategory.HighConsumption, "High Consumption Alert", "Daily usage exceeded your typical 7-day average."),
            (NotificationCategory.Maintenance, "Planned Grid Maintenance", "Brief smart-meter sync maintenance scheduled this weekend.")
        };

        var notifications = new List<Notification>();
        for (int n = 0; n < 20; n++)
        {
            var customer = customers[n % 4];
            var (cat, title, msg) = notifTemplates[n % notifTemplates.Length];
            notifications.Add(new Notification
            {
                UserId = customer.Id,
                Category = cat,
                Title = title,
                Message = msg,
                IsRead = n >= 8,
                Timestamp = nowUtc.AddDays(-n)
            });
        }
        db.Notifications.AddRange(notifications);

        // 10. AuditLogs (35 entries)
        var auditActions = new[]
        {
            ("VIEW_DASHBOARD", "EnterpriseDashboard"),
            ("EXPORT_PREVIEW", "ZoneConsumptionReport"),
            ("VIEW_METER", "Meter/MTR-1001"),
            ("VIEW_BILL", "Bill/INV-2026-11"),
            ("CHECK_SETTINGS", "ZoneSettings"),
            ("LOGIN_ATTEMPT", "AuthSession")
        };

        var auditLogs = new List<AuditLog>();
        for (int l = 1; l <= 35; l++)
        {
            var actor = l % 5 == 0 ? enterpriseAdmin : zoneAdmins[l % zoneAdmins.Count];
            var (action, resource) = auditActions[l % auditActions.Length];
            auditLogs.Add(new AuditLog
            {
                LogCode = $"LOG-{l:D4}",
                Timestamp = nowUtc.AddHours(-l * 3),
                UserId = actor.Id,
                UserName = actor.Name,
                Action = action,
                Resource = resource,
                Status = l % 11 == 0 ? AuditStatus.Failed : AuditStatus.Success
            });
        }
        db.AuditLogs.AddRange(auditLogs);

        // 11. EnterpriseSettings (1 record)
        db.EnterpriseSettings.Add(new EnterpriseSetting
        {
            DataRetentionDays = 365,
            AutoLogoutMinutes = 30,
            AuditLogRetentionDays = 730,
            TimeZone = "Asia/Kolkata",
            DefaultLanguage = "en-IN",
            Currency = "INR",
            DefaultEmailNotifications = true,
            DefaultSmsNotifications = true
        });

        await db.SaveChangesAsync(cancellationToken);
    }

    public static async Task SeedIdentityAsync(
        MdmsDbContext db,
        UserManager<ApplicationUser> userManager,
        RoleManager<IdentityRole<int>> roleManager,
        CancellationToken cancellationToken = default)
    {
        foreach (var roleName in Enum.GetNames<UserRole>())
        {
            if (!await roleManager.RoleExistsAsync(roleName))
            {
                await roleManager.CreateAsync(new IdentityRole<int>(roleName));
            }
        }

        // Seed Identity accounts for all users (Enterprise Admin, Zone Admins, and all Customers)
        var targetUsers = await db.Users
            .Where(u => !u.IdentityUserId.HasValue)
            .OrderBy(u => u.Id)
            .ToListAsync(cancellationToken);

        foreach (var domainUser in targetUsers)
        {
            if (domainUser.IdentityUserId.HasValue)
            {
                continue;
            }

            var existingIdentity = await userManager.FindByEmailAsync(domainUser.Email);
            if (existingIdentity is null)
            {
                existingIdentity = new ApplicationUser
                {
                    UserName = domainUser.Email,
                    Email = domainUser.Email,
                    EmailConfirmed = true,
                    PhoneNumber = domainUser.Phone,
                    IsActive = domainUser.Status == EntityStatus.Active
                };

                var createResult = await userManager.CreateAsync(existingIdentity, "Mdms@1234");
                if (!createResult.Succeeded)
                {
                    continue;
                }
            }

            var roleName = domainUser.Role.ToString();
            if (!await userManager.IsInRoleAsync(existingIdentity, roleName))
            {
                await userManager.AddToRoleAsync(existingIdentity, roleName);
            }

            domainUser.IdentityUserId = existingIdentity.Id;
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private static async Task BackfillZoneCoordinatesAsync(MdmsDbContext db, CancellationToken cancellationToken)
    {
        var coords = new Dictionary<string, (double Lat, double Lng)>
        {
            ["ZN-001"] = (28.6139, 77.2090), // Delhi NCR North
            ["ZN-002"] = (12.9716, 77.5946), // Bengaluru South
            ["ZN-003"] = (22.5726, 88.3639), // Kolkata East
            ["ZN-004"] = (18.5204, 73.8567)  // Pune West
        };

        var zones = await db.Zones
            .Where(z => z.Latitude == null || z.Longitude == null)
            .ToListAsync(cancellationToken);

        if (zones.Count == 0)
        {
            return;
        }

        foreach (var zone in zones)
        {
            if (coords.TryGetValue(zone.Code, out var c))
            {
                zone.Latitude ??= c.Lat;
                zone.Longitude ??= c.Lng;
            }
        }

        await db.SaveChangesAsync(cancellationToken);
    }

    private static async Task SeedHistoricalDemoPaymentsAsync(
        MdmsDbContext db,
        CancellationToken cancellationToken)
    {
        var nowUtc = DateTime.UtcNow;
        var currentMonth = new DateTime(
            nowUtc.Year,
            nowUtc.Month,
            1,
            0,
            0,
            0,
            DateTimeKind.Utc);
        var firstMonth = currentMonth.AddMonths(-11);
        var endMonth = currentMonth.AddMonths(1);
        var bills = await db.Bills
            .Where(bill =>
                bill.BillingMonth >= firstMonth &&
                bill.BillingMonth < endMonth)
            .OrderBy(bill => bill.Id)
            .ToListAsync(cancellationToken);
        var existingPayments = await db.Payments
            .AsNoTracking()
            .Select(payment => new
            {
                payment.BillId,
                payment.Status,
                payment.PaidAt
            })
            .ToListAsync(cancellationToken);
        var billIdsWithPayments = existingPayments
            .Select(payment => payment.BillId)
            .ToHashSet();
        var successfulBillIds = existingPayments
            .Where(payment => payment.Status == PaymentStatus.Success)
            .Select(payment => payment.BillId)
            .ToHashSet();
        var monthsWithRevenue = existingPayments
            .Where(payment =>
                payment.Status == PaymentStatus.Success &&
                payment.PaidAt >= firstMonth &&
                payment.PaidAt < endMonth)
            .Select(payment => payment.PaidAt.Year * 100 + payment.PaidAt.Month)
            .ToHashSet();

        foreach (var bill in bills.Where(bill =>
                     bill.Status == BillStatus.Paid &&
                     !successfulBillIds.Contains(bill.Id)))
        {
            AddDemoPayment(bill);
        }

        for (var offset = 0; offset < 12; offset++)
        {
            var month = firstMonth.AddMonths(offset);
            var monthKey = month.Year * 100 + month.Month;
            if (monthsWithRevenue.Contains(monthKey))
            {
                continue;
            }

            var unpaidBill = bills.FirstOrDefault(bill =>
                bill.BillingMonth.Year == month.Year &&
                bill.BillingMonth.Month == month.Month &&
                !billIdsWithPayments.Contains(bill.Id));

            if (unpaidBill is null)
            {
                continue;
            }

            unpaidBill.Status = BillStatus.Paid;
            AddDemoPayment(unpaidBill);
        }

        await db.SaveChangesAsync(cancellationToken);

        void AddDemoPayment(Bill bill)
        {
            var paidAt = DateTime.SpecifyKind(
                bill.BillingMonth.AddDays(5),
                DateTimeKind.Utc);
            bill.PaidOnDate = paidAt;

            db.Payments.Add(new Payment
            {
                BillId = bill.Id,
                CustomerId = bill.CustomerId,
                Amount = bill.TotalAmount,
                PaymentMethod = "Demo (seeded)",
                TransactionId = $"MDMS-DEMO-{bill.Id:D6}",
                Status = PaymentStatus.Success,
                PaidAt = paidAt
            });
            billIdsWithPayments.Add(bill.Id);
            successfulBillIds.Add(bill.Id);
            monthsWithRevenue.Add(paidAt.Year * 100 + paidAt.Month);
        }
    }

    private static int zIndex(List<Zone> zones, Zone zone) => zones.IndexOf(zone);
}
