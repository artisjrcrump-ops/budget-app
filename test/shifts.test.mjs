import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newShiftFor, weekSummary, dayParts } from '../js/calc.js';

const settings = { weekStart: 2, nyc: true, cashDeclared: 1, otherDeductions: 4.9, payday: 5 };
const shift = (date, period, start, end, credit, cash) => ({ date, period, start, end, hourly: 50, credit, cash, tipout: 0 });

test('a new shift on an empty day is a night shift', () => {
  assert.deepEqual(newShiftFor('2026-12-08', []), { date: '2026-12-08', period: 'Night', start: '16:00', end: '23:00' });
});

test('a second shift on a day with a night shift is a day shift', () => {
  const existing = [shift('2026-12-08', 'Night', '16:00', '23:00', 200, 40), shift('2026-12-07', 'Day', '12:00', '15:00', 0, 0)];
  assert.deepEqual(newShiftFor('2026-12-08', existing), { date: '2026-12-08', period: 'Day', start: '12:00', end: '15:00' });
  // A day that already has a day shift gets a night shift next.
  assert.equal(newShiftFor('2026-12-07', existing).period, 'Night');
});

test('a day shift and a night shift on the same date both count in the week', () => {
  const day = shift('2026-12-08', 'Day', '12:00', '15:00', 60, 20);
  const night = shift('2026-12-08', 'Night', '16:00', '23:00', 200, 40);
  const wk = weekSummary([day, night], '2026-12-08', settings);
  assert.equal(wk.shifts.length, 2);
  assert.equal(wk.cash, 60);
  assert.equal(wk.hours, 10);
  assert.equal(wk.net, 50 * 2 + 60 + 20 + 200 + 40);
});

test('a day card splits lunch and dinner, each with its own hourly rate', () => {
  const day = shift('2026-12-08', 'Day', '12:00', '15:00', 60, 20);
  const night = shift('2026-12-08', 'Night', '16:00', '23:00', 200, 40);
  // Given night first, lunch still comes first.
  const parts = dayParts([night, day]);
  assert.deepEqual(parts.map((p) => p.period), ['Day', 'Night']);
  assert.equal(parts[0].net, 130);
  assert.equal(parts[0].perHour, 130 / 3);
  assert.equal(parts[1].net, 290);
  assert.equal(parts[1].perHour, 290 / 7);
  // A night-only day has just the one section.
  assert.deepEqual(dayParts([night]).map((p) => p.period), ['Night']);
});
