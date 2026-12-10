
using MDMS.Domain.Entities;
using MDMS.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Data;

public sealed class MdmsDbContext : IdentityDbContext<ApplicationUser, IdentityRole<int>, int>
{
    public MdmsDbContext(DbContextOptions<MdmsDbContext> options) : base(options)
    {
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        PrepareAuditLogsAsync(lookupRoles: false, CancellationToken.None).GetAwaiter().GetResult();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        await PrepareAuditLogsAsync(lookupRoles: true, cancellationToken);
        return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    /// <summary>
    /// New audit rows written the legacy way (free-form action + "Type/Id" resource) are mapped
    /// onto the shared audit structure, and a missing actor role is filled from the user.
    /// </summary>
    private async Task PrepareAuditLogsAsync(bool lookupRoles, CancellationToken ct)
    {
        var added = ChangeTracker.Entries<AuditLog>()
            .Where(e => e.State == EntityState.Added)
            .Select(e => e.Entity)
            .ToList();
        if (added.Count == 0)
        {
            return;
        }

        foreach (var log in added)
        {
            Domain.Services.AuditNormalizer.Normalize(log);
        }

        var missingActor = added
            .Where(l => l.UserId.HasValue && (string.IsNullOrEmpty(l.ActorRole) || string.IsNullOrEmpty(l.UserName)))
            .ToList();
        if (missingActor.Count == 0 || !lookupRoles)
        {
            foreach (var log in missingActor.Where(l => string.IsNullOrEmpty(l.UserName)))
            {
                log.UserName = $"User {log.UserId}";
            }

            return;
        }

        var ids = missingActor.Select(l => l.UserId!.Value).Distinct().ToList();
        var actors = await Set<User>()
            .AsNoTracking()
            .Where(u => ids.Contains(u.Id))
            .Select(u => new { u.Id, u.Name, u.Role })
            .ToDictionaryAsync(u => u.Id, ct);
        foreach (var log in missingActor)
        {
            var actor = actors.GetValueOrDefault(log.UserId!.Value);
            if (string.IsNullOrEmpty(log.ActorRole))
            {
                log.ActorRole = actor?.Role.ToString() ?? "Unknown";
            }

            if (string.IsNullOrEmpty(log.UserName))
            {
                log.UserName = actor?.Name ?? $"User {log.UserId}";
            }
        }
    }

    public new DbSet<User> Users => Set<User>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<Meter> Meters => Set<Meter>();
    public DbSet<MeterReading> MeterReadings => Set<MeterReading>();
    public DbSet<Bill> Bills => Set<Bill>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<BillDay> BillDays => Set<BillDay>();
    public DbSet<Alert> Alerts => Set<Alert>();
    public DbSet<AlertNote> AlertNotes => Set<AlertNote>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<ZoneSetting> ZoneSettings => Set<ZoneSetting>();
    public DbSet<EnterpriseSetting> EnterpriseSettings => Set<EnterpriseSetting>();
    public DbSet<UserNotificationPreference> UserNotificationPreferences => Set<UserNotificationPreference>();
    public DbSet<NotificationDelivery> NotificationDeliveries => Set<NotificationDelivery>();
    public DbSet<ImportJob> ImportJobs => Set<ImportJob>();
    public DbSet<ImportRow> ImportRows => Set<ImportRow>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<ApplicationUser>(entity =>
        {
            entity.ToTable("AspNetUsers");
        });

        modelBuilder.Entity<User>(entity =>
        {
            entity.ToTable("Users");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Name).HasMaxLength(150).IsRequired();
            entity.Property(e => e.Email).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Phone).HasMaxLength(30).IsRequired();
            entity.Property(e => e.Role).HasConversion<string>().HasMaxLength(30);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.Version).IsConcurrencyToken();
            entity.HasIndex(e => e.Email).IsUnique();
            entity.HasIndex(e => e.IdentityUserId).IsUnique();

            entity.HasOne(e => e.Zone)
                .WithMany(z => z.Users)
                .HasForeignKey(e => e.ZoneId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne<ApplicationUser>()
                .WithOne()
                .HasForeignKey<User>(e => e.IdentityUserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Zone>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Code).HasMaxLength(20).IsRequired();
            entity.Property(e => e.Name).HasMaxLength(150).IsRequired();
            entity.Property(e => e.Location).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Pincode).HasMaxLength(20).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.Version).IsConcurrencyToken();
            entity.HasIndex(e => e.Code).IsUnique();

            entity.HasOne(e => e.AssignedAdmin)
                .WithMany()
                .HasForeignKey(e => e.AssignedAdminId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<Meter>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.MeterNumber).HasMaxLength(40).IsRequired();
            entity.Property(e => e.Address).HasMaxLength(300).IsRequired();
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.LastReading).HasPrecision(18, 2);
            entity.Property(e => e.TariffCategory).HasMaxLength(60).IsRequired();
            entity.Property(e => e.Version).IsConcurrencyToken();
            entity.HasIndex(e => e.MeterNumber).IsUnique();

            entity.HasOne(e => e.Owner)
                .WithMany(u => u.Meters)
                .HasForeignKey(e => e.OwnerId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(e => e.Zone)
                .WithMany(z => z.Meters)
                .HasForeignKey(e => e.ZoneId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<MeterReading>(entity =>
        {
            entity.HasKey(e => e.Id);
            // 4 decimals (0.1 Wh) so short-interval readings keep real meter resolution.
            entity.Property(e => e.ReadingValue).HasPrecision(18, 4);
            entity.Property(e => e.Source).HasMaxLength(60).IsRequired();
            entity.Property(e => e.Notes).HasMaxLength(300);
            entity.HasIndex(e => new { e.MeterId, e.ReadingTimestamp });

            entity.HasOne(e => e.Meter)
                .WithMany(m => m.Readings)
                .HasForeignKey(e => e.MeterId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Bill>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.TotalAmount).HasPrecision(18, 2);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);

            // Prevent duplicate bills for the same meter and billing month.
            entity.HasIndex(e => new { e.MeterId, e.BillingMonth })
                .IsUnique();

            entity.HasOne(e => e.Customer)
                .WithMany(u => u.Bills)
                .HasForeignKey(e => e.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(e => e.Meter)
                .WithMany(m => m.Bills)
                .HasForeignKey(e => e.MeterId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<Payment>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Amount).HasPrecision(18, 2);
            entity.Property(e => e.PaymentMethod).HasMaxLength(50).IsRequired();
            entity.Property(e => e.TransactionId).HasMaxLength(100).IsRequired();
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.HasIndex(e => e.TransactionId).IsUnique();

            entity.HasOne(e => e.Bill)
                .WithMany()
                .HasForeignKey(e => e.BillId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(e => e.Customer)
                .WithMany()
                .HasForeignKey(e => e.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<BillDay>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Reading).HasPrecision(18, 2);
            entity.Property(e => e.ConsumptionKwh).HasPrecision(18, 2);
            entity.Property(e => e.Cost).HasPrecision(18, 2);

            entity.HasOne(e => e.Bill)
                .WithMany(b => b.BillDays)
                .HasForeignKey(e => e.BillId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Alert>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Title).HasMaxLength(160).IsRequired();
            entity.Property(e => e.Message).HasMaxLength(500).IsRequired();
            entity.Property(e => e.Type).HasMaxLength(60).IsRequired();
            entity.Property(e => e.Rule).HasMaxLength(40);
            entity.Property(e => e.Severity).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.Value).HasPrecision(18, 4);
            entity.Property(e => e.Threshold).HasPrecision(18, 4);
            entity.Property(e => e.AcknowledgedBy).HasMaxLength(150);
            entity.Property(e => e.ResolvedBy).HasMaxLength(150);

            // At most one unresolved automatic alert per meter and rule (dedupe guard for
            // concurrent alert-engine runs).
            entity.HasIndex(e => new { e.MeterId, e.Rule })
                .IsUnique()
                .HasFilter("\"Rule\" IS NOT NULL AND \"MeterId\" IS NOT NULL AND \"Status\" <> 'Resolved'")
                .HasDatabaseName("IX_Alerts_MeterId_Rule_Unresolved");

            entity.HasOne(e => e.Zone)
                .WithMany(z => z.Alerts)
                .HasForeignKey(e => e.ZoneId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(e => e.Meter)
                .WithMany(m => m.Alerts)
                .HasForeignKey(e => e.MeterId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(e => e.Customer)
                .WithMany()
                .HasForeignKey(e => e.CustomerId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<AlertNote>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Author).HasMaxLength(150).IsRequired();
            entity.Property(e => e.Text).HasMaxLength(1000).IsRequired();
            entity.HasIndex(e => e.AlertId);

            entity.HasOne(e => e.Alert)
                .WithMany(a => a.Notes)
                .HasForeignKey(e => e.AlertId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Notification>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Category).HasConversion<string>().HasMaxLength(30);
            entity.Property(e => e.Title).HasMaxLength(160).IsRequired();
            entity.Property(e => e.Message).HasMaxLength(500).IsRequired();

            entity.HasOne(e => e.User)
                .WithMany(u => u.Notifications)
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(e => e.Alert)
                .WithMany()
                .HasForeignKey(e => e.AlertId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<NotificationDelivery>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Channel).HasConversion<string>().HasMaxLength(10);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(10);
            entity.Property(e => e.Recipient).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Subject).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Message).HasMaxLength(1000).IsRequired();
            entity.Property(e => e.Reason).HasMaxLength(200);
            entity.HasIndex(e => e.AlertId);
            entity.HasIndex(e => new { e.UserId, e.CreatedAt });

            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(e => e.Alert)
                .WithMany()
                .HasForeignKey(e => e.AlertId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(e => e.Notification)
                .WithMany()
                .HasForeignKey(e => e.NotificationId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<AuditLog>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.LogCode).HasMaxLength(30).IsRequired();
            entity.Property(e => e.UserName).HasMaxLength(150).IsRequired();
            entity.Property(e => e.Action).HasMaxLength(120).IsRequired();
            entity.Property(e => e.Resource).HasMaxLength(160).IsRequired();
            entity.Property(e => e.ActorRole).HasMaxLength(30).IsRequired();
            entity.Property(e => e.ResourceType).HasMaxLength(60).IsRequired();
            entity.Property(e => e.ResourceId).HasMaxLength(100);
            entity.Property(e => e.Description).HasMaxLength(500).IsRequired();
            entity.Property(e => e.Metadata).HasColumnType("jsonb");
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.HasIndex(e => e.LogCode).IsUnique();
            // Audit page: newest first, filtered by action / result.
            entity.HasIndex(e => e.Timestamp);
            entity.HasIndex(e => new { e.Action, e.Timestamp });

            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<EnterpriseSetting>()
            .Property(e => e.DateFormat)
            .HasMaxLength(20)
            .HasDefaultValue(EnterpriseDateFormats.Default);

        modelBuilder.Entity<ZoneSetting>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.HighConsumptionThreshold).HasPrecision(18, 2);
            entity.Property(e => e.LowConsumptionThreshold).HasPrecision(18, 2);
            // Live alert thresholds; database defaults fill existing zones on migration.
            entity.Property(e => e.AlertWindowMinutes).HasDefaultValue(15);
            entity.Property(e => e.HighConsumptionKw).HasPrecision(18, 3).HasDefaultValue(5m);
            entity.Property(e => e.LowConsumptionKw).HasPrecision(18, 3).HasDefaultValue(0.05m);
            entity.Property(e => e.MinReadingsPerWindow).HasDefaultValue(15);
            entity.Property(e => e.MaxReadingsPerWindow).HasDefaultValue(600);
            entity.Property(e => e.InactiveMeterMinutes).HasDefaultValue(5);
            entity.Property(e => e.Version).IsConcurrencyToken();
            entity.HasIndex(e => e.ZoneId).IsUnique();

            entity.HasOne(e => e.Zone)
                .WithOne(z => z.Setting)
                .HasForeignKey<ZoneSetting>(e => e.ZoneId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<EnterpriseSetting>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.TimeZone).HasMaxLength(80).IsRequired();
            entity.Property(e => e.DefaultLanguage).HasMaxLength(20).IsRequired();
            entity.Property(e => e.Currency).HasMaxLength(10).IsRequired();
            entity.Property(e => e.Version).IsConcurrencyToken();
        });

        modelBuilder.Entity<UserNotificationPreference>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.UserId).IsUnique();

            entity.HasOne(e => e.User)
                .WithOne(u => u.NotificationPreference)
                .HasForeignKey<UserNotificationPreference>(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ImportJob>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.JobType).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.FileName).HasMaxLength(255).IsRequired();

            entity.HasOne(e => e.Zone)
                .WithMany()
                .HasForeignKey(e => e.ZoneId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(e => e.UploadedByUser)
                .WithMany()
                .HasForeignKey(e => e.UploadedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ImportRow>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.RawDataJson).IsRequired();
            entity.Property(e => e.ErrorMessage).HasMaxLength(500);

            entity.HasOne(e => e.ImportJob)
                .WithMany(j => j.Rows)
                .HasForeignKey(e => e.ImportJobId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
