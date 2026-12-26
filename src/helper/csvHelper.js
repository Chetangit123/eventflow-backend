function escapeCsvCell(value) {
    if (value === null || value === undefined) return '';
    let str = value instanceof Date ? value.toISOString() : String(value);

    // Prevent formula injection in spreadsheet programs while preserving plain negative numbers
    if (/^[=+@]/.test(str) || (/^-/.test(str) && isNaN(Number(str)))) {
        str = `'${str}`;
    }

    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

function buildCsv(columns, rows) {
    const header = columns.map((c) => escapeCsvCell(c.label)).join(',');
    const body = (rows || []).map((row) =>
        columns
            .map((c) => {
                const raw = typeof c.value === 'function' ? c.value(row) : row?.[c.key];
                return escapeCsvCell(raw);
            })
            .join(',')
    );
    return '\uFEFF' + [header, ...body].join('\r\n');
}

function sendCsvResponse(res, filename, columns, rows) {
    const csv = buildCsv(columns, rows);
    const safeName = String(filename || 'export.csv').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    return res.status(200).send(csv);
}

module.exports = {
    escapeCsvCell,
    buildCsv,
    sendCsvResponse
};
