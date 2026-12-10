using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MDMS.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddUniqueMeterBillingMonthIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS ""IX_Bills_MeterId"";");

            migrationBuilder.Sql(
                @"CREATE UNIQUE INDEX IF NOT EXISTS ""IX_Bills_MeterId_BillingMonth"" ON ""Bills"" (""MeterId"", ""BillingMonth"");");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS ""IX_Bills_MeterId_BillingMonth"";");

            migrationBuilder.Sql(
                @"CREATE INDEX IF NOT EXISTS ""IX_Bills_MeterId"" ON ""Bills"" (""MeterId"");");
        }
    }
}
