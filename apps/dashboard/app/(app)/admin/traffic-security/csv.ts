/**
 * Escapes characters that can trigger CSV formula execution in spreadsheet software.
 * Prepends a single quote (') to cells starting with =, +, -, @, tab, or carriage return.
 */
export function sanitizeCsvField(field: unknown): string {
  if (field === null || field === undefined) return '""';
  let str = String(field);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}
