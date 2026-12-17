/** Minimal RFC-4180 CSV writer (UTF-8 with BOM so Excel shows Arabic correctly). */

export function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows, columns) {
  const head = columns.map(csvCell).join(',');
  const body = rows.map(r => columns.map(c => csvCell(r[c])).join(','));
  return '﻿' + [head, ...body].join('\r\n') + '\r\n';
}
