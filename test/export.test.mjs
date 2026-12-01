import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportFiles, yearToDate, shiftsCsv, weeksCsv } from '../js/export.js';
import { parseCsv } from '../js/csv.js';

const settings = { weekStart: 2, nyc: true, cashDeclared: 1, otherDeductions: 4.9, wage: 11.35, trainerWage: 17,
  tipoutRate: 0.28, payday: 5, balance: 500, balanceDate: '2026-11-20', balanceAt: 0 };
const shift = (date, credit, cash) => ({ id: date, date, role: 'Server', period: 'Night', start: '16:00', end: '00:00',
  hourly: 90.8, credit, cash, tipout: +((credit + cash) * 0.28).toFixed(2) });
const state = {
  settings, bills: [{ id: 'b', name: 'Rent', amount: 1600, dueDay: 5, repeat: 'monthly', paid: [] }],
  goals: [{ id: 'g', name: 'Emergency fund', target: 3000, targetDate: '2027-06-01', deposits: [{ amount: 100 }] }],
  shifts: [shift('2026-11-24', 800, 60), shift('2026-11-25', 600, 40), shift('2026-12-01', 700, 50)],
};

test('shifts csv has every shift and a pay date on a Friday', () => {
  const rows = parseCsv(shiftsCsv(state));
  assert.equal(rows.length, 4);
  assert.equal(rows[1][13], '2026-12-04');
});

test('weeks csv has one row per worked week with a deposited check', () => {
  const rows = parseCsv(weeksCsv(state));
  assert.equal(rows.length, 3);
  assert.ok(Number(rows[1][20]) > 0);
});

test('year to date adds up', () => {
  const y = yearToDate(state, '2026-12-01');
  assert.equal(y.shifts, 3);
  assert.equal(y.credit, 2100);
  assert.equal(y.cash, 150);
  assert.equal(y.hours, 24);
});

test('summary explains tax and files are named', () => {
  const files = exportFiles(state, '2026-12-01');
  assert.equal(files.length, 4);
  const md = files[0].text;
  assert.match(md, /Withheld on the next \$1/);
  assert.match(md, /Cash tips never go through the bank/);
  assert.match(md, /Rent/);
  assert.doesNotThrow(() => JSON.parse(files[3].text));
});
