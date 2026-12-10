using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace MDMS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddAlertEngine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Alerts_MeterId",
                table: "Alerts");

            migrationBuilder.AddColumn<int>(
                name: "AlertWindowMinutes",
                table: "ZoneSettings",
                type: "integer",
                nullable: false,
                defaultValue: 15);

            migrationBuilder.AddColumn<decimal>(
                name: "HighConsumptionKw",
                table: "ZoneSettings",
                type: "numeric(18,3)",
                precision: 18,
                scale: 3,
                nullable: false,
                defaultValue: 5m);

            migrationBuilder.AddColumn<int>(
                name: "InactiveMeterMinutes",
                table: "ZoneSettings",
                type: "integer",
                nullable: false,
                defaultValue: 5);

            migrationBuilder.AddColumn<decimal>(
                name: "LowConsumptionKw",
                table: "ZoneSettings",
                type: "numeric(18,3)",
                precision: 18,
                scale: 3,
                nullable: false,
                defaultValue: 0.05m);

            migrationBuilder.AddColumn<int>(
                name: "MaxReadingsPerWindow",
                table: "ZoneSettings",
                type: "integer",
                nullable: false,
                defaultValue: 600);

            migrationBuilder.AddColumn<int>(
                name: "MinReadingsPerWindow",
                table: "ZoneSettings",
                type: "integer",
                nullable: false,
                defaultValue: 15);

            migrationBuilder.AddColumn<DateTime>(
                name: "AcknowledgedAt",
                table: "Alerts",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AcknowledgedBy",
                table: "Alerts",
                type: "character varying(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "CustomerId",
                table: "Alerts",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ResolvedAt",
                table: "Alerts",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ResolvedBy",
                table: "Alerts",
                type: "character varying(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Rule",
                table: "Alerts",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Threshold",
                table: "Alerts",
                type: "numeric(18,4)",
                precision: 18,
                scale: 4,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Value",
                table: "Alerts",
                type: "numeric(18,4)",
                precision: 18,
                scale: 4,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AlertNotes",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    AlertId = table.Column<int>(type: "integer", nullable: false),
                    Author = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    Text = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AlertNotes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AlertNotes_Alerts_AlertId",
                        column: x => x.AlertId,
                        principalTable: "Alerts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_CustomerId",
                table: "Alerts",
                column: "CustomerId");

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_MeterId_Rule_Unresolved",
                table: "Alerts",
                columns: new[] { "MeterId", "Rule" },
                unique: true,
                filter: "\"Rule\" IS NOT NULL AND \"MeterId\" IS NOT NULL AND \"Status\" <> 'Resolved'");

            migrationBuilder.CreateIndex(
                name: "IX_AlertNotes_AlertId",
                table: "AlertNotes",
                column: "AlertId");

            migrationBuilder.AddForeignKey(
                name: "FK_Alerts_Users_CustomerId",
                table: "Alerts",
                column: "CustomerId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            // Severity scale is now Low / Medium / High / Critical.
            migrationBuilder.Sql("""UPDATE "Alerts" SET "Severity" = 'Medium' WHERE "Severity" = 'Warning';""");
            migrationBuilder.Sql("""UPDATE "Alerts" SET "Severity" = 'Low' WHERE "Severity" = 'Info';""");

            // Existing alerts: record the meter's owner as the affected customer.
            migrationBuilder.Sql("""
                UPDATE "Alerts" a SET "CustomerId" = m."OwnerId"
                FROM "Meters" m
                WHERE a."MeterId" = m."Id" AND a."CustomerId" IS NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""UPDATE "Alerts" SET "Severity" = 'Warning' WHERE "Severity" IN ('High', 'Medium');""");
            migrationBuilder.Sql("""UPDATE "Alerts" SET "Severity" = 'Info' WHERE "Severity" = 'Low';""");

            migrationBuilder.DropForeignKey(
                name: "FK_Alerts_Users_CustomerId",
                table: "Alerts");

            migrationBuilder.DropTable(
                name: "AlertNotes");

            migrationBuilder.DropIndex(
                name: "IX_Alerts_CustomerId",
                table: "Alerts");

            migrationBuilder.DropIndex(
                name: "IX_Alerts_MeterId_Rule_Unresolved",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "AlertWindowMinutes",
                table: "ZoneSettings");

            migrationBuilder.DropColumn(
                name: "HighConsumptionKw",
                table: "ZoneSettings");

            migrationBuilder.DropColumn(
                name: "InactiveMeterMinutes",
                table: "ZoneSettings");

            migrationBuilder.DropColumn(
                name: "LowConsumptionKw",
                table: "ZoneSettings");

            migrationBuilder.DropColumn(
                name: "MaxReadingsPerWindow",
                table: "ZoneSettings");

            migrationBuilder.DropColumn(
                name: "MinReadingsPerWindow",
                table: "ZoneSettings");

            migrationBuilder.DropColumn(
                name: "AcknowledgedAt",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "AcknowledgedBy",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "CustomerId",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "ResolvedAt",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "ResolvedBy",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "Rule",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "Threshold",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "Value",
                table: "Alerts");

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_MeterId",
                table: "Alerts",
                column: "MeterId");
        }
    }
}
