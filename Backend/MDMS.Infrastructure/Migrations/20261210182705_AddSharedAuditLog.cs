using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MDMS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddSharedAuditLog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DateFormat",
                table: "EnterpriseSettings",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "DD MMM YYYY");

            migrationBuilder.AddColumn<string>(
                name: "ActorRole",
                table: "AuditLogs",
                type: "character varying(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Description",
                table: "AuditLogs",
                type: "character varying(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Metadata",
                table: "AuditLogs",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ResourceId",
                table: "AuditLogs",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ResourceType",
                table: "AuditLogs",
                type: "character varying(60)",
                maxLength: 60,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_AuditLogs_Action_Timestamp",
                table: "AuditLogs",
                columns: new[] { "Action", "Timestamp" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditLogs_Timestamp",
                table: "AuditLogs",
                column: "Timestamp");

            // 1. Remove the mock audit rows the development seeder used to create.
            migrationBuilder.Sql("""
                DELETE FROM "AuditLogs"
                WHERE "LogCode" ~ '^LOG-[0-9]{4}$'
                  AND "Action" IN ('VIEW_DASHBOARD', 'EXPORT_PREVIEW', 'VIEW_METER', 'VIEW_BILL', 'CHECK_SETTINGS', 'LOGIN_ATTEMPT');
                """);

            // 2. Fill the shared fields for existing rows (description uses the original action).
            migrationBuilder.Sql("""
                UPDATE "AuditLogs" a SET
                    "ResourceType" = COALESCE(NULLIF(substring(a."Resource" from '^([A-Za-z][A-Za-z0-9]*)'), ''), 'Unknown'),
                    "ResourceId" = NULLIF(substring(a."Resource" from '^[A-Za-z][A-Za-z0-9]*/(\S+)'), ''),
                    "Description" = LEFT(initcap(lower(replace(a."Action", '_', ' '))) || ': ' || a."Resource", 500),
                    "ActorRole" = COALESCE((SELECT u."Role" FROM "Users" u WHERE u."Id" = a."UserId"), 'System')
                WHERE a."ResourceType" = '';
                """);

            // 3. Map legacy action names onto the shared vocabulary (same map as AuditNormalizer).
            foreach (var (legacy, (action, resourceType)) in MDMS.Domain.Services.AuditNormalizer.LegacyActions)
            {
                var legacySql = legacy.Replace("'", "''");
                migrationBuilder.Sql(
                    $"""UPDATE "AuditLogs" SET "Action" = '{action}' WHERE "Action" = '{legacySql}';""");
                if (resourceType is not null)
                {
                    migrationBuilder.Sql(
                        $"""UPDATE "AuditLogs" SET "ResourceType" = '{resourceType}' WHERE "Action" = '{action}' AND "ResourceType" = 'Unknown';""");
                }
            }

            migrationBuilder.Sql("""
                UPDATE "AuditLogs"
                SET "Action" = substring("Action" from '^(CREATE|UPDATE|DELETE|ACTIVATE|DEACTIVATE)_')
                WHERE "Action" ~ '^(CREATE|UPDATE|DELETE|ACTIVATE|DEACTIVATE)_.+';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AuditLogs_Action_Timestamp",
                table: "AuditLogs");

            migrationBuilder.DropIndex(
                name: "IX_AuditLogs_Timestamp",
                table: "AuditLogs");

            migrationBuilder.DropColumn(
                name: "DateFormat",
                table: "EnterpriseSettings");

            migrationBuilder.DropColumn(
                name: "ActorRole",
                table: "AuditLogs");

            migrationBuilder.DropColumn(
                name: "Description",
                table: "AuditLogs");

            migrationBuilder.DropColumn(
                name: "Metadata",
                table: "AuditLogs");

            migrationBuilder.DropColumn(
                name: "ResourceId",
                table: "AuditLogs");

            migrationBuilder.DropColumn(
                name: "ResourceType",
                table: "AuditLogs");
        }
    }
}
