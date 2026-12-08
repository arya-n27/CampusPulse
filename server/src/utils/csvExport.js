const FORMULA_TRIGGER_PATTERN = /^[\s]*[=+\-@\t\r]/;

/**
 * Neutralize potential spreadsheet formula injection by prefixing dangerous leading characters.
 */
export function neutralizeCsvFormula(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return '';
  }
  const str = String(rawValue);
  if (!str) return '';

  if (FORMULA_TRIGGER_PATTERN.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Escape a single CSV cell according to RFC 4180 and formula-injection protection.
 */
export function escapeCsvCell(value) {
  const safeStr = neutralizeCsvFormula(value);
  if (/[",\r\n]/.test(safeStr)) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

/**
 * Build a UTF-8 CSV string with BOM for full Excel Unicode compatibility.
 */
export function buildCsvDocument(headers, rows) {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function slugifyFilenamePart(value) {
  const slug = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'all-events';
}

export function buildCsvFilename(exportType, scopeName = 'all-events') {
  const datePart = new Date().toISOString().slice(0, 10);
  const safeScope = slugifyFilenamePart(scopeName);
  return `campuspulse-${exportType}-${safeScope}-${datePart}.csv`;
}
