using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MDMS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddPhase3TariffBillingAndAlertSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
                ALTER TABLE ""Bills"" ADD COLUMN IF NOT EXISTS ""UnitsConsumed"" numeric(18,2) NOT NULL DEFAULT 0;
                ALTER TABLE ""Bills"" ADD COLUMN IF NOT EXISTS ""EnergyCharge"" numeric(18,2) NOT NULL DEFAULT 0;
                ALTER TABLE ""Bills"" ADD COLUMN IF NOT EXISTS ""FixedCharge"" numeric(18,2) NOT NULL DEFAULT 0;
                ALTER TABLE ""Bills"" ADD COLUMN IF NOT EXISTS ""TaxAmount"" numeric(18,2) NOT NULL DEFAULT 0;
                ALTER TABLE ""Bills"" ADD COLUMN IF NOT EXISTS ""LateFee"" numeric(18,2) NOT NULL DEFAULT 0;
                ALTER TABLE ""Bills"" ADD COLUMN IF NOT EXISTS ""GeneratedAt"" timestamp with time zone NOT NULL DEFAULT NOW();

                ALTER TABLE ""Payments"" ADD COLUMN IF NOT EXISTS ""RazorpayOrderId"" character varying(100) NULL;

                ALTER TABLE ""Alerts"" ADD COLUMN IF NOT EXISTS ""Rule"" character varying(60) NOT NULL DEFAULT '';
                ALTER TABLE ""Alerts"" ADD COLUMN IF NOT EXISTS ""WhoChanged"" character varying(150) NULL;
                ALTER TABLE ""Alerts"" ADD COLUMN IF NOT EXISTS ""ChangedAt"" timestamp with time zone NULL;
                ALTER TABLE ""Alerts"" ADD COLUMN IF NOT EXISTS ""Note"" character varying(500) NULL;
            ");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "UnitsConsumed", table: "Bills");
            migrationBuilder.DropColumn(name: "EnergyCharge", table: "Bills");
            migrationBuilder.DropColumn(name: "FixedCharge", table: "Bills");
            migrationBuilder.DropColumn(name: "TaxAmount", table: "Bills");
            migrationBuilder.DropColumn(name: "LateFee", table: "Bills");
            migrationBuilder.DropColumn(name: "GeneratedAt", table: "Bills");

            migrationBuilder.DropColumn(name: "RazorpayOrderId", table: "Payments");

            migrationBuilder.DropColumn(name: "Rule", table: "Alerts");
            migrationBuilder.DropColumn(name: "WhoChanged", table: "Alerts");
            migrationBuilder.DropColumn(name: "ChangedAt", table: "Alerts");
            migrationBuilder.DropColumn(name: "Note", table: "Alerts");
        }
    }
}
