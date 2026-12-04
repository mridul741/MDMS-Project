using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class ImportJob
{
    public int Id { get; set; }
    public ImportJobType JobType { get; set; }
    public ImportJobStatus Status { get; set; }
    public int ZoneId { get; set; }
    public int UploadedByUserId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public int TotalRows { get; set; }
    public int ValidRows { get; set; }
    public int InvalidRows { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? CommittedAtUtc { get; set; }

    public Zone Zone { get; set; } = null!;
    public User UploadedByUser { get; set; } = null!;
    public ICollection<ImportRow> Rows { get; set; } = new List<ImportRow>();
}

public sealed class ImportRow
{
    public int Id { get; set; }
    public int ImportJobId { get; set; }
    public int RowNumber { get; set; }
    public string RawDataJson { get; set; } = string.Empty;
    public bool IsValid { get; set; }
    public string? ErrorMessage { get; set; }

    public ImportJob ImportJob { get; set; } = null!;
}
