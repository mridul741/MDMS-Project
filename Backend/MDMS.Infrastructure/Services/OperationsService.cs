using System.ComponentModel.DataAnnotations;
using System.Text;
using System.Text.Json;
using MDMS.Application.DTOs.Bills;
using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.Notifications;
using MDMS.Application.DTOs.Operations;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using MDMS.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace MDMS.Infrastructure.Services;

public sealed class OperationsService : IOperationsService
{
    private readonly MdmsDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly IEmailService _emailService;
    private readonly ILogger<OperationsService> _logger;

    static OperationsService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public OperationsService(
        MdmsDbContext db,
        UserManager<ApplicationUser> userManager,
        IEmailService emailService,
        ILogger<OperationsService> logger)
    {
        _db = db;
        _userManager = userManager;
        _emailService = emailService;
        _logger = logger;
    }

    public async Task<CsvImportPreviewDto> PreviewCustomerImportAsync(
        Stream csvStream,
        string fileName,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var zoneId = RequireZoneAdminZone(actor);
        var rows = await ParseCsvRowsAsync(csvStream, ct);
        if (rows.Count == 0)
        {
            throw new ArgumentException("CSV file is empty or missing data rows.");
        }

        var existingEmails = (await _db.Users.AsNoTracking().Select(u => u.Email.ToLower()).ToListAsync(ct)).ToHashSet();
        var seenEmails = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var emailAttr = new EmailAddressAttribute();

        var job = new ImportJob
        {
            JobType = ImportJobType.Customers,
            Status = ImportJobStatus.Previewed,
            ZoneId = zoneId,
            UploadedByUserId = actor.DomainUserId,
            FileName = string.IsNullOrWhiteSpace(fileName) ? "customers.csv" : Path.GetFileName(fileName),
            TotalRows = rows.Count,
            CreatedAtUtc = DateTime.UtcNow
        };

        var previewRows = new List<CsvPreviewRowDto>();
        for (int i = 0; i < rows.Count; i++)
        {
            var dict = rows[i];
            var name = dict.GetValueOrDefault("Name", "").Trim();
            var email = dict.GetValueOrDefault("Email", "").Trim().ToLowerInvariant();
            var phone = dict.GetValueOrDefault("Phone", "").Trim();

            var errors = new List<string>();
            if (string.IsNullOrWhiteSpace(name)) errors.Add("Name is required.");
            if (string.IsNullOrWhiteSpace(email) || !emailAttr.IsValid(email)) errors.Add("Valid Email is required.");
            else if (existingEmails.Contains(email)) errors.Add($"Email '{email}' already exists.");
            else if (!seenEmails.Add(email)) errors.Add($"Duplicate Email '{email}' in CSV.");
            if (string.IsNullOrWhiteSpace(phone)) errors.Add("Phone is required.");

            var isValid = errors.Count == 0;
            var errMsg = isValid ? null : string.Join(" ", errors);

            job.Rows.Add(new ImportRow
            {
                RowNumber = i + 2,
                RawDataJson = JsonSerializer.Serialize(new { Name = name, Email = email, Phone = phone }),
                IsValid = isValid,
                ErrorMessage = errMsg
            });

            previewRows.Add(new CsvPreviewRowDto(i + 2, dict, isValid, errMsg));
        }

        job.ValidRows = previewRows.Count(r => r.IsValid);
        job.InvalidRows = previewRows.Count(r => !r.IsValid);

        _db.ImportJobs.Add(job);
        await _db.SaveChangesAsync(ct);

        return new CsvImportPreviewDto(
            job.Id, job.JobType.ToString(), job.FileName, job.TotalRows, job.ValidRows, job.InvalidRows, previewRows);
    }

    public async Task<CsvImportCommitResultDto> CommitCustomerImportAsync(
        int importJobId,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var zoneId = RequireZoneAdminZone(actor);
        var job = await _db.ImportJobs
            .Include(j => j.Rows)
            .FirstOrDefaultAsync(j => j.Id == importJobId && j.JobType == ImportJobType.Customers, ct)
            ?? throw new KeyNotFoundException($"Import job {importJobId} was not found.");

        if (job.ZoneId != zoneId)
        {
            throw new UnauthorizedAccessException("Cannot commit an import job from another zone.");
        }

        if (job.Status == ImportJobStatus.Committed)
        {
            throw new ArgumentException("This import job has already been committed.");
        }

        if (job.InvalidRows > 0)
        {
            throw new ArgumentException("Import contains invalid rows. Fix all row errors before committing.");
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        int count = 0;

        foreach (var row in job.Rows.OrderBy(r => r.RowNumber))
        {
            var data = JsonSerializer.Deserialize<Dictionary<string, string>>(row.RawDataJson)
                ?? throw new InvalidOperationException("Corrupted import row.");
            var name = data["Name"];
            var email = data["Email"];
            var phone = data["Phone"];

            var appUser = new ApplicationUser
            {
                UserName = email,
                Email = email,
                EmailConfirmed = true,
                PhoneNumber = phone,
                IsActive = true
            };

            var createRes = await _userManager.CreateAsync(appUser, $"Mdms!{Guid.NewGuid():N}"[..16]);
            if (!createRes.Succeeded)
            {
                throw new ArgumentException($"Row {row.RowNumber}: {string.Join("; ", createRes.Errors.Select(e => e.Description))}");
            }

            var roleResult = await _userManager.AddToRoleAsync(appUser, UserRole.Customer.ToString());
            if (!roleResult.Succeeded)
            {
                throw new ArgumentException(
                    $"Row {row.RowNumber}: {string.Join("; ", roleResult.Errors.Select(e => e.Description))}");
            }

            var customer = new User
            {
                Name = name,
                Email = email,
                Phone = phone,
                Role = UserRole.Customer,
                ZoneId = zoneId,
                IdentityUserId = appUser.Id,
                Status = EntityStatus.Active,
                CreatedAtUtc = DateTime.UtcNow
            };
            _db.Users.Add(customer);
            await _db.SaveChangesAsync(ct);

            _db.UserNotificationPreferences.Add(new UserNotificationPreference
            {
                UserId = customer.Id,
                EmailEnabled = true,
                SmsEnabled = false
            });
            count++;
        }

        job.Status = ImportJobStatus.Committed;
        job.CommittedAtUtc = DateTime.UtcNow;
        await AddAuditAsync(actor.DomainUserId, "CSV_IMPORT_CUSTOMERS", $"ImportJob/{job.Id}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new CsvImportCommitResultDto(job.Id, count, $"Successfully imported {count} customers.");
    }

    public async Task<CsvImportPreviewDto> PreviewMeterImportAsync(
        Stream csvStream,
        string fileName,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var zoneId = RequireZoneAdminZone(actor);
        var rows = await ParseCsvRowsAsync(csvStream, ct);
        if (rows.Count == 0)
        {
            throw new ArgumentException("CSV file is empty or missing data rows.");
        }

        var existingMeters = (await _db.Meters.AsNoTracking().Select(m => m.MeterNumber.ToUpper()).ToListAsync(ct)).ToHashSet();
        var zoneCustomers = await _db.Users
            .AsNoTracking()
            .Where(u => u.Role == UserRole.Customer && u.ZoneId == zoneId)
            .ToDictionaryAsync(u => u.Email.ToLower(), u => u.Id, ct);

        var seenNumbers = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        var job = new ImportJob
        {
            JobType = ImportJobType.Meters,
            Status = ImportJobStatus.Previewed,
            ZoneId = zoneId,
            UploadedByUserId = actor.DomainUserId,
            FileName = string.IsNullOrWhiteSpace(fileName) ? "meters.csv" : Path.GetFileName(fileName),
            TotalRows = rows.Count,
            CreatedAtUtc = DateTime.UtcNow
        };

        var previewRows = new List<CsvPreviewRowDto>();
        for (int i = 0; i < rows.Count; i++)
        {
            var dict = rows[i];
            var meterNum = dict.GetValueOrDefault("MeterNumber", "").Trim().ToUpperInvariant();
            var ownerEmail = dict.GetValueOrDefault("OwnerEmail", "").Trim().ToLowerInvariant();
            var address = dict.GetValueOrDefault("Address", "").Trim();
            var tariff = dict.GetValueOrDefault("TariffCategory", "Residential-A").Trim();

            var errors = new List<string>();
            if (string.IsNullOrWhiteSpace(meterNum)) errors.Add("MeterNumber is required.");
            else if (existingMeters.Contains(meterNum)) errors.Add($"MeterNumber '{meterNum}' already exists.");
            else if (!seenNumbers.Add(meterNum)) errors.Add($"Duplicate MeterNumber '{meterNum}' in CSV.");

            if (string.IsNullOrWhiteSpace(ownerEmail) || !zoneCustomers.TryGetValue(ownerEmail, out var ownerId))
            {
                errors.Add($"OwnerEmail '{ownerEmail}' not found in your assigned zone.");
                ownerId = 0;
            }
            if (string.IsNullOrWhiteSpace(address)) errors.Add("Address is required.");

            var isValid = errors.Count == 0;
            var errMsg = isValid ? null : string.Join(" ", errors);

            job.Rows.Add(new ImportRow
            {
                RowNumber = i + 2,
                RawDataJson = JsonSerializer.Serialize(new
                {
                    MeterNumber = meterNum,
                    OwnerId = ownerId.ToString(),
                    Address = address,
                    TariffCategory = string.IsNullOrWhiteSpace(tariff) ? "Residential-A" : tariff
                }),
                IsValid = isValid,
                ErrorMessage = errMsg
            });

            previewRows.Add(new CsvPreviewRowDto(i + 2, dict, isValid, errMsg));
        }

        job.ValidRows = previewRows.Count(r => r.IsValid);
        job.InvalidRows = previewRows.Count(r => !r.IsValid);

        _db.ImportJobs.Add(job);
        await _db.SaveChangesAsync(ct);

        return new CsvImportPreviewDto(
            job.Id, job.JobType.ToString(), job.FileName, job.TotalRows, job.ValidRows, job.InvalidRows, previewRows);
    }

    public async Task<CsvImportCommitResultDto> CommitMeterImportAsync(
        int importJobId,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var zoneId = RequireZoneAdminZone(actor);
        var job = await _db.ImportJobs
            .Include(j => j.Rows)
            .FirstOrDefaultAsync(j => j.Id == importJobId && j.JobType == ImportJobType.Meters, ct)
            ?? throw new KeyNotFoundException($"Import job {importJobId} was not found.");

        if (job.ZoneId != zoneId)
        {
            throw new UnauthorizedAccessException("Cannot commit an import job from another zone.");
        }

        if (job.Status == ImportJobStatus.Committed)
        {
            throw new ArgumentException("This import job has already been committed.");
        }

        if (job.InvalidRows > 0)
        {
            throw new ArgumentException("Import contains invalid rows. Fix all row errors before committing.");
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        int count = 0;

        foreach (var row in job.Rows.OrderBy(r => r.RowNumber))
        {
            var data = JsonSerializer.Deserialize<Dictionary<string, string>>(row.RawDataJson)
                ?? throw new InvalidOperationException("Corrupted import row.");

            _db.Meters.Add(new Meter
            {
                MeterNumber = data["MeterNumber"],
                OwnerId = int.Parse(data["OwnerId"]),
                ZoneId = zoneId,
                Address = data["Address"],
                TariffCategory = data["TariffCategory"],
                Status = EntityStatus.Active,
                LastReading = 0m,
                InstalledDate = DateTime.UtcNow
            });
            count++;
        }

        job.Status = ImportJobStatus.Committed;
        job.CommittedAtUtc = DateTime.UtcNow;
        await AddAuditAsync(actor.DomainUserId, "CSV_IMPORT_METERS", $"ImportJob/{job.Id}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new CsvImportCommitResultDto(job.Id, count, $"Successfully imported {count} meters.");
    }

    public async Task<FileExportResultDto> ExportMetersCsvAsync(
        int? zoneId,
        string? search,
        string? status,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var scopedZoneId = ResolveScopedZone(actor, zoneId);
        var query = _db.Meters
            .AsNoTracking()
            .Include(m => m.Owner)
            .Include(m => m.Zone)
            .AsQueryable();

        if (scopedZoneId.HasValue) query = query.Where(m => m.ZoneId == scopedZoneId.Value);
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<EntityStatus>(status.Trim(), true, out var st))
            query = query.Where(m => m.Status == st);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(m => m.MeterNumber.ToLower().Contains(term) || m.Owner.Name.ToLower().Contains(term));
        }

        var rows = await query.OrderBy(m => m.Id).ToListAsync(ct);
        var sb = new StringBuilder();
        sb.AppendLine("MeterNumber,Owner,Zone,Status,LastReading,TariffCategory");
        foreach (var m in rows)
        {
            sb.AppendLine(string.Join(",",
                SanitizeCsvCell(m.MeterNumber),
                SanitizeCsvCell(m.Owner.Name),
                SanitizeCsvCell(m.Zone.Name),
                SanitizeCsvCell(m.Status.ToString()),
                m.LastReading.ToString("F2"),
                SanitizeCsvCell(m.TariffCategory)));
        }

        await AddAuditAsync(actor.DomainUserId, "CSV_EXPORT_METERS", "Meters", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new FileExportResultDto(Encoding.UTF8.GetBytes(sb.ToString()), "text/csv", $"meters_export_{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    public async Task<FileExportResultDto> ExportCustomersCsvAsync(
        int? zoneId,
        string? search,
        string? status,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var scopedZoneId = ResolveScopedZone(actor, zoneId);
        var query = _db.Users
            .AsNoTracking()
            .Include(u => u.Zone)
            .Include(u => u.Meters)
            .Where(u => u.Role == UserRole.Customer);

        if (scopedZoneId.HasValue) query = query.Where(u => u.ZoneId == scopedZoneId.Value);
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<EntityStatus>(status.Trim(), true, out var st))
            query = query.Where(u => u.Status == st);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(u => u.Name.ToLower().Contains(term) || u.Email.ToLower().Contains(term));
        }

        var rows = await query.OrderBy(u => u.Id).ToListAsync(ct);
        var sb = new StringBuilder();
        sb.AppendLine("Name,Email,Phone,Zone,Meters,Status");
        foreach (var c in rows)
        {
            sb.AppendLine(string.Join(",",
                SanitizeCsvCell(c.Name),
                SanitizeCsvCell(c.Email),
                SanitizeCsvCell(c.Phone),
                SanitizeCsvCell(c.Zone?.Name ?? ""),
                c.Meters.Count.ToString(),
                SanitizeCsvCell(c.Status.ToString())));
        }

        await AddAuditAsync(actor.DomainUserId, "CSV_EXPORT_CUSTOMERS", "Customers", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new FileExportResultDto(Encoding.UTF8.GetBytes(sb.ToString()), "text/csv", $"customers_export_{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    public async Task<FileExportResultDto> ExportAuditLogsCsvAsync(
        string? user,
        string? status,
        DateTime? fromDate,
        DateTime? toDate,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        if (actor.Role != "EnterpriseAdmin")
        {
            throw new UnauthorizedAccessException("Only Enterprise Admins can export audit logs.");
        }

        var rows = await QueryAuditLogs(user, status, fromDate, toDate).ToListAsync(ct);
        var sb = new StringBuilder();
        sb.AppendLine("LogCode,TimestampUtc,User,Action,Resource,Status");
        foreach (var l in rows)
        {
            sb.AppendLine(string.Join(",",
                SanitizeCsvCell(l.LogCode),
                l.Timestamp.ToString("u"),
                SanitizeCsvCell(l.UserName),
                SanitizeCsvCell(l.Action),
                SanitizeCsvCell(l.Resource),
                SanitizeCsvCell(l.Status.ToString())));
        }

        return new FileExportResultDto(Encoding.UTF8.GetBytes(sb.ToString()), "text/csv", $"audit_logs_{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    public async Task<BulkDeactivateResponseDto> BulkDeactivateMetersAsync(
        BulkDeactivateRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var outcomes = new List<BulkOutcomeItemDto>();
        foreach (var id in request.Ids.Distinct())
        {
            var meter = await _db.Meters.FirstOrDefaultAsync(m => m.Id == id, ct);
            if (meter is null)
            {
                outcomes.Add(new BulkOutcomeItemDto(id, $"#{id}", false, "Meter not found."));
                continue;
            }
            if (actor.Role == "ZoneAdmin" && meter.ZoneId != actor.ZoneId)
            {
                outcomes.Add(new BulkOutcomeItemDto(id, meter.MeterNumber, false, "Forbidden: meter is in another zone."));
                continue;
            }

            meter.Status = EntityStatus.Deactivated;
            meter.Version++;
            outcomes.Add(new BulkOutcomeItemDto(id, meter.MeterNumber, true, "Deactivated."));
        }

        var succeeded = outcomes.Count(o => o.Success);
        await AddAuditAsync(actor.DomainUserId, "BULK_DEACTIVATE_METERS", $"Meters({succeeded}/{outcomes.Count})", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new BulkDeactivateResponseDto(outcomes.Count, succeeded, outcomes.Count - succeeded, outcomes);
    }

    public async Task<BulkDeactivateResponseDto> BulkDeactivateCustomersAsync(
        BulkDeactivateRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var outcomes = new List<BulkOutcomeItemDto>();
        foreach (var id in request.Ids.Distinct())
        {
            var customer = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && u.Role == UserRole.Customer, ct);
            if (customer is null)
            {
                outcomes.Add(new BulkOutcomeItemDto(id, $"#{id}", false, "Customer not found."));
                continue;
            }
            if (actor.Role == "ZoneAdmin" && customer.ZoneId != actor.ZoneId)
            {
                outcomes.Add(new BulkOutcomeItemDto(id, customer.Email, false, "Forbidden: customer is in another zone."));
                continue;
            }

            if (customer.IdentityUserId.HasValue)
            {
                var appUser = await _userManager.FindByIdAsync(customer.IdentityUserId.Value.ToString());
                if (appUser is null)
                {
                    outcomes.Add(new BulkOutcomeItemDto(id, customer.Email, false, "Linked identity account was not found."));
                    continue;
                }

                var previousActiveState = appUser.IsActive;
                appUser.IsActive = false;
                var updateResult = await _userManager.UpdateAsync(appUser);
                if (!updateResult.Succeeded)
                {
                    appUser.IsActive = previousActiveState;
                    _db.Entry(appUser).State = EntityState.Unchanged;
                    var message = string.Join("; ", updateResult.Errors.Select(e => e.Description));
                    outcomes.Add(new BulkOutcomeItemDto(id, customer.Email, false, message));
                    continue;
                }
            }

            customer.Status = EntityStatus.Deactivated;
            customer.Version++;
            outcomes.Add(new BulkOutcomeItemDto(id, customer.Email, true, "Deactivated."));
        }

        var succeeded = outcomes.Count(o => o.Success);
        await AddAuditAsync(actor.DomainUserId, "BULK_DEACTIVATE_CUSTOMERS", $"Customers({succeeded}/{outcomes.Count})", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new BulkDeactivateResponseDto(outcomes.Count, succeeded, outcomes.Count - succeeded, outcomes);
    }

    public async Task<FileExportResultDto> GenerateBillPdfAsync(
        int billId,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var bill = await _db.Bills
            .AsNoTracking()
            .Include(b => b.Customer)
            .Include(b => b.Meter)
                .ThenInclude(m => m.Zone)
            .Include(b => b.BillDays)
            .FirstOrDefaultAsync(b => b.Id == billId, ct)
            ?? throw new KeyNotFoundException($"Bill {billId} was not found.");

        if (actor.Role == "Customer" && bill.CustomerId != actor.DomainUserId)
        {
            throw new UnauthorizedAccessException("You cannot download another customer's bill PDF.");
        }
        if (actor.Role == "ZoneAdmin" && bill.Meter.ZoneId != actor.ZoneId)
        {
            throw new UnauthorizedAccessException("Zone Admin cannot download a bill PDF from another zone.");
        }

        var days = bill.BillDays.OrderBy(d => d.Date).ToList();
        var pdfBytes = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(24);
                page.DefaultTextStyle(x => x.FontSize(10));

                page.Header().Column(col =>
                {
                    col.Item().Text($"MDMS Electricity Bill â€” {bill.BillingMonth:MMMM yyyy}").Bold().FontSize(16);
                    col.Item().Text($"Generated: {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC | Zone: {bill.Meter.Zone.Name} | Meter: {bill.Meter.MeterNumber}").FontSize(9).FontColor(Colors.Grey.Darken1);
                });

                page.Content().PaddingVertical(12).Column(col =>
                {
                    col.Spacing(8);
                    col.Item().Text($"Customer: {bill.Customer.Name} ({bill.Customer.Email})");
                    var totalUnits = days.Sum(day => day.ConsumptionKwh);
                    var isOverdue = bill.Status != BillStatus.Paid &&
                                    BillingCalculator.IsOverdue(
                                        bill.DueDate,
                                        DateTime.UtcNow.Date);
                    var charges = BillingCalculator.Calculate(totalUnits, isOverdue);
                    var status = isOverdue ? BillStatus.Overdue : bill.Status;
                    col.Item().Text($"Due Date: {bill.DueDate:yyyy-MM-dd} | Status: {status} | Total Amount: INR {charges.TotalAmount:F2}").Bold();
                    col.Item().Text($"Energy: INR {charges.EnergyCharge:F2} | Fixed: INR {charges.FixedCharge:F2} | Tax: INR {charges.ElectricityTax:F2} | Late fee: INR {charges.LateFee:F2}");

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.RelativeColumn(2);
                            c.RelativeColumn(2);
                            c.RelativeColumn(2);
                            c.RelativeColumn(2);
                        });
                        table.Header(h =>
                        {
                            h.Cell().Text("Date").Bold();
                            h.Cell().Text("Reading").Bold();
                            h.Cell().Text("Consumption (kWh)").Bold();
                            h.Cell().Text("Cost (INR)").Bold();
                        });
                        foreach (var d in days)
                        {
                            table.Cell().Text(d.Date.ToString("yyyy-MM-dd"));
                            table.Cell().Text(d.Reading.ToString("F2"));
                            table.Cell().Text(d.ConsumptionKwh.ToString("F2"));
                            table.Cell().Text(d.Cost.ToString("F2"));
                        }
                    });
                });
            });
        }).GeneratePdf();

        return new FileExportResultDto(pdfBytes, "application/pdf", $"MDMS_Bill_{bill.Meter.MeterNumber}_{bill.BillingMonth:yyyyMM}.pdf");
    }

    public async Task<ConsumptionReportDto> GetConsumptionReportAsync(
        int? zoneId,
        int? meterId,
        string range,
        DateTime? startDate,
        DateTime? endDate,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var scopedZoneId = ResolveScopedZone(actor, zoneId);
        var metersQuery = _db.Meters.AsNoTracking().Include(m => m.Zone).AsQueryable();
        if (scopedZoneId.HasValue) metersQuery = metersQuery.Where(m => m.ZoneId == scopedZoneId.Value);
        if (meterId.HasValue)
        {
            var meter = await metersQuery.FirstOrDefaultAsync(m => m.Id == meterId.Value, ct)
                ?? throw new UnauthorizedAccessException("Requested meter is outside your authorised scope or does not exist.");
            metersQuery = metersQuery.Where(m => m.Id == meter.Id);
        }

        var meters = await metersQuery.ToListAsync(ct);
        var meterIds = meters.Select(m => m.Id).ToHashSet();

        var bills = await _db.Bills
            .AsNoTracking()
            .Where(b => meterIds.Contains(b.MeterId))
            .OrderBy(b => b.BillingMonth)
            .ToListAsync(ct);

        var effEnd = endDate?.ToUniversalTime() ?? DateTime.UtcNow;
        var effStart = startDate?.ToUniversalTime() ?? effEnd.AddMonths(-6);

        var filteredBills = bills.Where(b => b.BillingMonth >= effStart.Date.AddDays(-31) && b.BillingMonth <= effEnd).ToList();
        var groupedByMonth = filteredBills
            .GroupBy(b => b.BillingMonth.ToString("MMM yyyy"))
            .Select(g => new ChartPointDto(g.Key, Math.Round(g.Sum(b => b.TotalAmount / 7.25m), 2)))
            .ToList();

        var rows = meters
            .GroupBy(m => m.Zone.Name)
            .Select(g => new ConsumptionReportRowDto(
                g.Key,
                Math.Round(filteredBills.Where(b => g.Any(m => m.Id == b.MeterId)).Sum(b => b.TotalAmount / 7.25m), 2),
                g.Count()))
            .ToList();

        var totalKwh = Math.Round(groupedByMonth.Sum(p => p.Value), 2);
        var scopeLabel = scopedZoneId.HasValue ? $"Zone {scopedZoneId.Value}" : "All Zones";

        return new ConsumptionReportDto(
            scopeLabel,
            string.IsNullOrWhiteSpace(range) ? "Month" : range,
            effStart,
            effEnd,
            totalKwh,
            groupedByMonth,
            rows);
    }

    public async Task<FileExportResultDto> GenerateAuditLogsPdfAsync(
        string? user,
        string? status,
        DateTime? fromDate,
        DateTime? toDate,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        if (actor.Role != "EnterpriseAdmin")
        {
            throw new UnauthorizedAccessException("Only Enterprise Admins can export audit log PDFs.");
        }

        var logs = await QueryAuditLogs(user, status, fromDate, toDate).Take(200).ToListAsync(ct);
        var pdfBytes = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(20);
                page.DefaultTextStyle(x => x.FontSize(9));

                page.Header().Column(col =>
                {
                    col.Item().Text("MDMS Audit Logs Report").Bold().FontSize(15);
                    col.Item().Text($"Generated: {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC | Records: {logs.Count}").FontSize(8).FontColor(Colors.Grey.Darken1);
                });

                page.Content().PaddingVertical(10).Table(table =>
                {
                    table.ColumnsDefinition(c =>
                    {
                        c.RelativeColumn(2);
                        c.RelativeColumn(2);
                        c.RelativeColumn(2);
                        c.RelativeColumn(2);
                        c.RelativeColumn(2);
                        c.RelativeColumn(1);
                    });
                    table.Header(h =>
                    {
                        h.Cell().Text("Log Code").Bold();
                        h.Cell().Text("Timestamp (UTC)").Bold();
                        h.Cell().Text("User").Bold();
                        h.Cell().Text("Action").Bold();
                        h.Cell().Text("Resource").Bold();
                        h.Cell().Text("Status").Bold();
                    });
                    foreach (var l in logs)
                    {
                        table.Cell().Text(l.LogCode);
                        table.Cell().Text(l.Timestamp.ToString("yyyy-MM-dd HH:mm"));
                        table.Cell().Text(l.UserName);
                        table.Cell().Text(l.Action);
                        table.Cell().Text(l.Resource);
                        table.Cell().Text(l.Status.ToString());
                    }
                });
            });
        }).GeneratePdf();

        return new FileExportResultDto(pdfBytes, "application/pdf", $"MDMS_AuditLogs_{DateTime.UtcNow:yyyyMMdd}.pdf");
    }

    public async Task<IReadOnlyList<ZoneMapMarkerDto>> GetZoneMapMarkersAsync(
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var query = _db.Zones.AsNoTracking().AsQueryable();
        if (actor.Role == "ZoneAdmin")
        {
            var zoneId = actor.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
            query = query.Where(z => z.Id == zoneId);
        }

        var zones = await query.OrderBy(z => z.Id).ToListAsync(ct);
        var zoneIds = zones.Select(z => z.Id).ToHashSet();

        var customerCounts = await _db.Users
            .AsNoTracking()
            .Where(u => u.Role == UserRole.Customer && u.ZoneId != null && zoneIds.Contains(u.ZoneId.Value))
            .GroupBy(u => u.ZoneId!.Value)
            .Select(g => new { ZoneId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.ZoneId, x => x.Count, ct);

        // Unresolved alerts per zone: open, acknowledged, and critical (open or acknowledged).
        var alertCounts = await _db.Alerts
            .AsNoTracking()
            .Where(a => zoneIds.Contains(a.ZoneId) && a.Status != AlertStatus.Resolved)
            .GroupBy(a => a.ZoneId)
            .Select(g => new
            {
                ZoneId = g.Key,
                Open = g.Count(a => a.Status == AlertStatus.Open),
                Acknowledged = g.Count(a => a.Status == AlertStatus.Acknowledged),
                Critical = g.Count(a => a.Severity == AlertSeverity.Critical)
            })
            .ToDictionaryAsync(x => x.ZoneId, ct);

        var latestMonth = await _db.Bills.AsNoTracking().MaxAsync(b => (DateTime?)b.BillingMonth, ct);
        var monthlyTotals = latestMonth.HasValue
            ? await _db.Bills
                .AsNoTracking()
                .Where(b => b.BillingMonth == latestMonth.Value && zoneIds.Contains(b.Meter.ZoneId))
                .GroupBy(b => b.Meter.ZoneId)
                .Select(g => new { ZoneId = g.Key, Amount = g.Sum(b => b.TotalAmount) })
                .ToDictionaryAsync(x => x.ZoneId, x => Math.Round(x.Amount / 7.25m, 2), ct)
            : new Dictionary<int, decimal>();

        return zones.Select(z => new ZoneMapMarkerDto(
            z.Id,
            z.Code,
            z.Name,
            z.Location,
            z.Latitude,
            z.Longitude,
            customerCounts.GetValueOrDefault(z.Id, 0),
            monthlyTotals.GetValueOrDefault(z.Id, 0m),
            alertCounts.TryGetValue(z.Id, out var counts) ? counts.Critical : 0,
            z.Status.ToString(),
            counts?.Open ?? 0,
            counts?.Acknowledged ?? 0)).ToList();
    }

    public async Task<NotificationsFeedDto> GetNotificationFeedAsync(
        int userId,
        bool unreadOnly,
        CancellationToken ct = default)
    {
        var allForUser = _db.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == userId);

        var unreadCount = await allForUser.CountAsync(n => !n.IsRead, ct);

        var filtered = unreadOnly ? allForUser.Where(n => !n.IsRead) : allForUser;
        var items = await filtered
            .OrderByDescending(n => n.Timestamp)
            .Select(n => new NotificationDto(
                n.Id,
                n.Category.ToString(),
                n.Title,
                n.Message,
                n.IsRead,
                n.Timestamp,
                n.AlertId))
            .ToListAsync(ct);

        return new NotificationsFeedDto(unreadCount, items);
    }

    public async Task MarkNotificationReadAsync(int notificationId, int userId, CancellationToken ct = default)
    {
        var notif = await _db.Notifications.FirstOrDefaultAsync(n => n.Id == notificationId, ct)
            ?? throw new KeyNotFoundException($"Notification {notificationId} was not found.");

        if (notif.UserId != userId)
        {
            throw new UnauthorizedAccessException("You cannot modify another user's notification.");
        }

        if (!notif.IsRead)
        {
            notif.IsRead = true;
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task<int> MarkAllNotificationsReadAsync(int userId, CancellationToken ct = default)
    {
        var unread = await _db.Notifications
            .Where(n => n.UserId == userId && !n.IsRead)
            .ToListAsync(ct);

        foreach (var n in unread)
        {
            n.IsRead = true;
        }

        if (unread.Count > 0)
        {
            await _db.SaveChangesAsync(ct);
        }

        return unread.Count;
    }

    private IQueryable<AuditLog> QueryAuditLogs(string? user, string? status, DateTime? fromDate, DateTime? toDate)
    {
        var query = _db.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(user))
        {
            var term = user.Trim().ToLowerInvariant();
            query = query.Where(l => l.UserName.ToLower().Contains(term) || l.Action.ToLower().Contains(term));
        }
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<AuditStatus>(status.Trim(), true, out var st))
            query = query.Where(l => l.Status == st);
        if (fromDate.HasValue) query = query.Where(l => l.Timestamp >= fromDate.Value.ToUniversalTime());
        if (toDate.HasValue) query = query.Where(l => l.Timestamp <= toDate.Value.ToUniversalTime());
        return query.OrderByDescending(l => l.Timestamp);
    }

    private static int RequireZoneAdminZone(CurrentUserContext actor)
    {
        if (actor.Role != "ZoneAdmin")
        {
            throw new UnauthorizedAccessException("Only Zone Admins can perform zone CSV imports.");
        }
        return actor.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
    }

    private static int? ResolveScopedZone(CurrentUserContext actor, int? requestedZoneId)
    {
        if (actor.Role == "ZoneAdmin")
        {
            if (requestedZoneId.HasValue && requestedZoneId.Value != actor.ZoneId)
            {
                throw new UnauthorizedAccessException("Zone Admin cannot access another zone.");
            }
            return actor.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        }
        return requestedZoneId;
    }

    private static async Task<List<Dictionary<string, string>>> ParseCsvRowsAsync(Stream csvStream, CancellationToken ct)
    {
        using var reader = new StreamReader(csvStream, Encoding.UTF8, leaveOpen: true);
        var source = await reader.ReadToEndAsync(ct);
        var records = ParseCsvRecords(source);
        if (records.Count == 0)
        {
            return new List<Dictionary<string, string>>();
        }

        var headers = records[0].Select(header => header.Trim()).ToList();
        var result = new List<Dictionary<string, string>>();
        foreach (var columns in records.Skip(1))
        {
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < headers.Count; i++)
            {
                dict[headers[i]] = i < columns.Count ? columns[i] : string.Empty;
            }
            result.Add(dict);
        }
        return result;
    }

    private static List<List<string>> ParseCsvRecords(string source)
    {
        source = source.TrimStart('\uFEFF');
        var records = new List<List<string>>();
        var record = new List<string>();
        var current = new StringBuilder();
        var inQuotes = false;
        var fieldWasQuoted = false;
        var afterClosingQuote = false;

        void FinishField()
        {
            record.Add(fieldWasQuoted ? current.ToString() : current.ToString().Trim());
            current.Clear();
            fieldWasQuoted = false;
            afterClosingQuote = false;
        }

        void FinishRecord()
        {
            FinishField();
            if (record.Any(value => value.Length > 0))
            {
                records.Add(record);
            }
            record = new List<string>();
        }

        for (var index = 0; index < source.Length; index++)
        {
            var ch = source[index];
            if (inQuotes)
            {
                if (ch == '"' && index + 1 < source.Length && source[index + 1] == '"')
                {
                    current.Append('"');
                    index++;
                }
                else if (ch == '"')
                {
                    inQuotes = false;
                    afterClosingQuote = true;
                }
                else
                {
                    current.Append(ch);
                }
                continue;
            }

            if (afterClosingQuote)
            {
                if (ch == ',')
                {
                    FinishField();
                }
                else if (ch is '\r' or '\n')
                {
                    FinishRecord();
                    if (ch == '\r' && index + 1 < source.Length && source[index + 1] == '\n')
                    {
                        index++;
                    }
                }
                else if (!char.IsWhiteSpace(ch))
                {
                    throw new ArgumentException("CSV contains unexpected characters after a quoted field.");
                }
                continue;
            }

            if (ch == '"' && current.ToString().Trim().Length == 0)
            {
                current.Clear();
                fieldWasQuoted = true;
                inQuotes = true;
            }
            else if (ch == '"')
            {
                throw new ArgumentException("CSV contains an unexpected quote in an unquoted field.");
            }
            else if (ch == ',')
            {
                FinishField();
            }
            else if (ch is '\r' or '\n')
            {
                FinishRecord();
                if (ch == '\r' && index + 1 < source.Length && source[index + 1] == '\n')
                {
                    index++;
                }
            }
            else
            {
                current.Append(ch);
            }
        }

        if (inQuotes)
        {
            throw new ArgumentException("CSV contains an unclosed quoted field.");
        }
        if (current.Length > 0 || record.Count > 0 || afterClosingQuote)
        {
            FinishRecord();
        }

        return records;
    }

    private static string SanitizeCsvCell(string? raw)
    {
        var value = raw ?? string.Empty;
        if (value.Length > 0 && value[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            value = "'" + value;
        }
        value = value.Replace("\"", "\"\"");
        return $"\"{value}\"";
    }

    public async Task<GenerateBillsResultDto> GenerateMonthlyBillsAsync(
        DateTime billingMonth,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        if (actor.Role != "EnterpriseAdmin")
        {
            throw new UnauthorizedAccessException(
                "Only Enterprise Admins can generate monthly bills.");
        }

        var monthStart = new DateTime(billingMonth.Year, billingMonth.Month, 1);
        var nextMonth = monthStart.AddMonths(1);
        var daysInMonth = DateTime.DaysInMonth(monthStart.Year, monthStart.Month);

        var utcStart = DateTime.SpecifyKind(
            monthStart.AddHours(-5).AddMinutes(-30), DateTimeKind.Utc);

        var utcEnd = DateTime.SpecifyKind(
            nextMonth.AddDays(1).AddHours(-5).AddMinutes(-30), DateTimeKind.Utc);

        var meters = await _db.Meters
            .Include(m => m.Owner)
            .Include(m => m.Readings)
            .Where(m => m.Status == EntityStatus.Active &&
                        m.Owner.Status == EntityStatus.Active)
            .ToListAsync(ct);

        var existingMeterIds = await _db.Bills
            .Where(b => b.BillingMonth == monthStart)
            .Select(b => b.MeterId)
            .ToListAsync(ct);

        var existingSet = existingMeterIds.ToHashSet();
        var created = 0;
        var skipped = 0;
        var messages = new List<string>();
        var billNotifications = new List<(int UserId, string Name, string Email, string Message)>();

        foreach (var meter in meters)
        {
            if (existingSet.Contains(meter.Id))
            {
                skipped++;
                messages.Add($"Meter {meter.MeterNumber}: bill already exists.");
                continue;
            }

            var readings = meter.Readings
                .Where(r => r.ReadingTimestamp >= utcStart.AddDays(-1) &&
                            r.ReadingTimestamp <= utcEnd)
                .OrderBy(r => r.ReadingTimestamp)
                .ToList();

            var dailyReadings = readings
                .GroupBy(r => r.ReadingTimestamp.AddHours(5).AddMinutes(30).Date)
                .Select(g => g.OrderBy(r => r.ReadingTimestamp).Last())
                .OrderBy(r => r.ReadingTimestamp)
                .ToList();

            var dailyUsage = new List<(DateTime Date, decimal Reading, decimal Units)>();

            for (var i = 1; i < dailyReadings.Count; i++)
            {
                var previous = dailyReadings[i - 1];
                var current = dailyReadings[i];

                var consumptionDate = previous.ReadingTimestamp
                    .AddHours(5).AddMinutes(30).Date;

                if (consumptionDate < monthStart || consumptionDate >= nextMonth)
                    continue;

                var units = current.ReadingValue - previous.ReadingValue;

                if (units < 0)
                {
                    dailyUsage.Clear();
                    break;
                }

                dailyUsage.Add((
                    consumptionDate,
                    current.ReadingValue,
                    decimal.Round(units, 2)));
            }

            if (dailyUsage.Count != daysInMonth)
            {
                skipped++;
                messages.Add(
                    $"Meter {meter.MeterNumber}: incomplete reading coverage " +
                    $"({dailyUsage.Count}/{daysInMonth} days).");
                continue;
            }

            var totalUnits = dailyUsage.Sum(d => d.Units);

            if (totalUnits <= 0)
            {
                skipped++;
                messages.Add($"Meter {meter.MeterNumber}: no valid consumption.");
                continue;
            }

            var totalAmount = BillingCalculator.Calculate(totalUnits).TotalAmount;
            var dueDate = nextMonth.AddDays(11);
            var isOverdue = BillingCalculator.IsOverdue(
                dueDate,
                DateTime.UtcNow.Date);
            var amountDue = totalAmount +
                            (isOverdue ? BillingCalculator.LateFee : 0m);

            var bill = new Bill
            {
                CustomerId = meter.OwnerId,
                MeterId = meter.Id,
                BillingMonth = monthStart,
                TotalAmount = totalAmount,
                DueDate = dueDate,
                Status = isOverdue ? BillStatus.Overdue : BillStatus.Pending
            };

            decimal allocatedCost = 0m;

            for (var i = 0; i < dailyUsage.Count; i++)
            {
                var day = dailyUsage[i];

                var cost = i == dailyUsage.Count - 1
                    ? totalAmount - allocatedCost
                    : decimal.Round(
                        totalAmount * day.Units / totalUnits,
                        2,
                        MidpointRounding.AwayFromZero);

                allocatedCost += cost;

                bill.BillDays.Add(new BillDay
                {
                    Date = day.Date,
                    Reading = day.Reading,
                    ConsumptionKwh = day.Units,
                    Cost = cost
                });
            }

            _db.Bills.Add(bill);

            _db.Notifications.Add(new Notification
            {
                UserId = meter.OwnerId,
                Category = NotificationCategory.BillGenerated,
                Title = "Monthly bill generated",
                Message = $"Your {monthStart:MMMM yyyy} electricity bill " +
                          $"of ₹{amountDue:F2} is ready. " +
                          $"Due date: {bill.DueDate:dd MMM yyyy}.",
                IsRead = false,
                Timestamp = DateTime.UtcNow
            });
            billNotifications.Add((
                meter.OwnerId,
                meter.Owner.Name,
                meter.Owner.Email,
                $"Your {monthStart:MMMM yyyy} electricity bill of ₹{amountDue:F2} is ready. Due date: {bill.DueDate:dd MMM yyyy}."));

            created++;
            existingSet.Add(meter.Id);

            messages.Add(
                $"Meter {meter.MeterNumber}: bill generated for " +
                $"{totalUnits:F2} units (₹{totalAmount:F2}).");
        }

        if (created > 0)
        {
            await AddAuditAsync(
                actor.DomainUserId,
                "Monthly bills generated",
                $"{monthStart:MMMM yyyy}: {created} bills created",
                AuditStatus.Success,
                ct);
        }

        await _db.SaveChangesAsync(ct);

        if (billNotifications.Count > 0)
        {
            var userIds = billNotifications.Select(item => item.UserId).Distinct().ToList();
            var emailOptIns = await _db.UserNotificationPreferences
                .AsNoTracking()
                .Where(preference =>
                    userIds.Contains(preference.UserId) && preference.EmailEnabled)
                .Select(preference => preference.UserId)
                .ToHashSetAsync(ct);
            var smsOptIns = await _db.UserNotificationPreferences
                .AsNoTracking()
                .Where(preference =>
                    userIds.Contains(preference.UserId) && preference.SmsEnabled)
                .Select(preference => preference.UserId)
                .ToHashSetAsync(ct);

            foreach (var notification in billNotifications)
            {
                if (emailOptIns.Contains(notification.UserId))
                {
                    try
                    {
                        await _emailService.SendNotificationEmailAsync(
                            notification.Email,
                            notification.Name,
                            "Your monthly electricity bill is ready",
                            notification.Message,
                            ct);
                    }
                    catch (Exception exception)
                    {
                        _logger.LogError(
                            exception,
                            "Bill email notification failed for customer {CustomerId}.",
                            notification.UserId);
                    }
                }

                if (smsOptIns.Contains(notification.UserId))
                {
                    _logger.LogInformation(
                        "Simulated bill SMS notification for customer {CustomerId}: {Message}",
                        notification.UserId,
                        notification.Message);
                }
            }
        }

        return new GenerateBillsResultDto(
            monthStart, created, skipped, messages);
    }

    private async Task AddAuditAsync(int actorDomainUserId, string action, string resource, AuditStatus status, CancellationToken ct)
    {
        var actorName = await _db.Users.Where(u => u.Id == actorDomainUserId).Select(u => u.Name).FirstOrDefaultAsync(ct) ?? "System";
        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = $"LOG-{DateTime.UtcNow:yyyyMMddHHmmssfff}-{Random.Shared.Next(10, 99)}",
            Timestamp = DateTime.UtcNow,
            UserId = actorDomainUserId,
            UserName = actorName,
            Action = action,
            Resource = resource,
            Status = status
        });
    }
}
