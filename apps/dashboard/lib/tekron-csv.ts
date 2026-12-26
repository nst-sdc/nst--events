type Cell = string | number | null;
export function reportCSV(rows: Cell[][]) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = String(cell ?? '');
          const safe =
            typeof cell === 'string' && /^\s*[=+@-]/.test(value)
              ? "'" + value
              : value;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
}
export function downloadReport(name: string, rows: Cell[][]) {
  const url = URL.createObjectURL(
    new Blob(['\ufeff', reportCSV(rows)], { type: 'text/csv;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'tekron-' + name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
