function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }
  let str = String(value);
  // Mitigate spreadsheet formula injection while preserving plain text
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function generateCsv(headers, rows) {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(h.getValue(row))).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

module.exports = {
  escapeCsvCell,
  generateCsv,
};
