using MDMS.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Data;

public sealed class MdmsDbContext : DbContext
{
    public MdmsDbContext(DbContextOptions<MdmsDbContext> options) : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<Meter> Meters => Set<Meter>();
    public DbSet<MeterReading> MeterReadings => Set<MeterReading>();
    public DbSet<Bill> Bills => Set<Bill>();
    public DbSet<BillDay> BillDays => Set<BillDay>();
    public DbSet<Alert> Alerts => Set<Alert>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<ZoneSetting> ZoneSettings => Set<ZoneSetting>();
    public DbSet<EnterpriseSetting> EnterpriseSettings => Set<EnterpriseSetting>();
    public DbSet<UserNotificationPreference> UserNotificationPreferences => Set<UserNotificationPreference>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<MailMessage> MailMessages => Set<MailMessage>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<User>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Name).HasMaxLength(150).IsRequired();
            entity.Property(e => e.Email).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Phone).HasMaxLength(30).IsRequired();
            entity.Property(e => e.Address).HasMaxLength(300);
            entity.Property(e => e.PasswordHash).HasMaxLength(300).IsRequired();
            entity.Property(e => e.ThemePreference).HasMaxLength(20).HasDefaultValue("light");
            entity.Property(e => e.LanguagePreference).HasMaxLength(10).HasDefaultValue("en");
            entity.Property(e => e.Role).HasConversion<string>().HasMaxLength(30);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.HasIndex(e => e.Email).IsUnique();

            entity.HasOne(e => e.Zone)
                .WithMany(z => z.Users)
                .HasForeignKey(e => e.ZoneId)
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
            entity.Property(e => e.ReadingValue).HasPrecision(18, 2);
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

            entity.HasOne(e => e.Customer)
                .WithMany(u => u.Bills)
                .HasForeignKey(e => e.CustomerId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(e => e.Meter)
                .WithMany(m => m.Bills)
                .HasForeignKey(e => e.MeterId)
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
            entity.Property(e => e.Severity).HasConversion<string>().HasMaxLength(20);
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);

            entity.HasOne(e => e.Zone)
                .WithMany(z => z.Alerts)
                .HasForeignKey(e => e.ZoneId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(e => e.Meter)
                .WithMany(m => m.Alerts)
                .HasForeignKey(e => e.MeterId)
                .OnDelete(DeleteBehavior.SetNull);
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
        });

        modelBuilder.Entity<AuditLog>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.LogCode).HasMaxLength(30).IsRequired();
            entity.Property(e => e.UserName).HasMaxLength(150).IsRequired();
            entity.Property(e => e.Action).HasMaxLength(120).IsRequired();
            entity.Property(e => e.Resource).HasMaxLength(160).IsRequired();
            entity.Property(e => e.Status).HasConversion<string>().HasMaxLength(20);
            entity.HasIndex(e => e.LogCode).IsUnique();

            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<ZoneSetting>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.HighConsumptionThreshold).HasPrecision(18, 2);
            entity.Property(e => e.LowConsumptionThreshold).HasPrecision(18, 2);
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

        modelBuilder.Entity<PasswordResetToken>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Token).HasMaxLength(120).IsRequired();
            entity.Property(e => e.Email).HasMaxLength(200).IsRequired();
            entity.HasIndex(e => e.Token).IsUnique();

            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<MailMessage>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.To).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Subject).HasMaxLength(250).IsRequired();
            entity.Property(e => e.Type).HasMaxLength(30).IsRequired();
            entity.Property(e => e.Link).HasMaxLength(300);
        });
    }
}
