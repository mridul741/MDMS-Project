export interface CsvColumn<Row> {
  header: string;
  accessor: (row: Row) => string | number | boolean | null | undefined;
}

export interface ParsedCsvResult {
  headers: string[];
  rows: Record<string, string>[];
}

export function parseCsv(text: string): ParsedCsvResult {
  const source = text.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let record: string[] = [];
  let value = "";
  let quoted = false;
  let valueWasQuoted = false;

  const finishValue = () => {
    record.push(valueWasQuoted ? value : value.trim());
    value = "";
    valueWasQuoted = false;
  };
  const finishRecord = () => {
    finishValue();
    if (record.some((cell) => cell.length > 0)) records.push(record);
    record = [];
  };

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
      continue;
    }

    if (character === '"' && value.trim().length === 0) {
      value = "";
      valueWasQuoted = true;
      quoted = true;
    } else if (character === ",") {
      finishValue();
    } else if (character === "\r" || character === "\n") {
      finishRecord();
      if (character === "\r" && source[index + 1] === "\n") index += 1;
    } else {
      value += character;
    }
  }

  if (quoted) throw new SyntaxError("CSV contains an unclosed quoted field.");
  if (value.length > 0 || record.length > 0) finishRecord();

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].map((header) => header.trim());
  const rows = records.slice(1).map((values) => {
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header] = values[idx] ?? "";
    });
    return record;
  });

  return { headers, rows };
}

function escapeCsvCell(value: unknown): string {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToCsv<Row>(
  filename: string,
  columns: CsvColumn<Row>[],
  rows: Row[],
): void {
  const headerLine = columns.map((col) => escapeCsvCell(col.header)).join(",");
  const dataLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(col.accessor(row))).join(","),
  );
  triggerCsvDownload(filename, [headerLine, ...dataLines].join("\r\n"));
}

export function downloadCsvTemplate(
  filename: string,
  headers: string[],
  sampleRow?: string[],
): void {
  const lines = [headers.map((h) => escapeCsvCell(h)).join(",")];
  if (sampleRow && sampleRow.length > 0) {
    lines.push(sampleRow.map((cell) => escapeCsvCell(cell)).join(","));
  }
  triggerCsvDownload(filename, lines.join("\r\n"));
}
