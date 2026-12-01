import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paydayFor, cashflow } from '../js/cashflow.js';

const settings = { weekStart: 2, nyc: true, cashDeclared: 1, otherDeductions: 4.9, payday: 5 };
const shift = (date, credit, cash = 0) => ({ date, start: '16:00', end: '23:00', hourly: 79.45, credit, cash, tipout: 0 });

test('a Tue-Mon week is paid the Friday after it ends', () => {
  assert.equal(paydayFor('2026-10-06', 5), '2026-10-16');
  assert.equal(paydayFor('2026-10-13', 5), '2026-10-23');
});

test('safe to spend is the low point before the next check', () => {
  const shifts = [shift('2026-10-13', 300, 100), shift('2026-10-14', 300), shift('2026-10-18', 300, 50)];
  const bills = [
    { id: 'r', name: 'Rent', amount: 1600, repeat: 'monthly', dueDay: 8 },
    { id: 'c', name: 'Con Ed', amount: 190, repeat: 'monthly', dueDay: 21 },
  ];
  const flow = cashflow({ shifts, bills, settings: { ...settings, balance: 500, balanceDate: '2026-10-17' } }, '2026-10-19');
  // Cash from the 10/18 shift is in hand; the 10/13 cash was already in the balance.
  assert.equal(flow.now, 550);
  assert.equal(flow.nextPayday, '2026-10-23');
  assert.equal(flow.safe, 360);
  const rent = flow.events.find((e) => e.label === 'Rent');
  assert.equal(rent.date, '2026-11-08');
  assert.ok(flow.events.some((e) => e.kind === 'pay' && e.date === '2026-10-23' && e.amount > 0));
});

test('bills marked paid are left out', () => {
  const bills = [{ id: 'c', name: 'Con Ed', amount: 190, repeat: 'monthly', dueDay: 21, paid: ['2026-10'] }];
  const flow = cashflow({ shifts: [], bills, settings: { ...settings, balance: 100, balanceDate: '2026-10-17' } }, '2026-10-17');
  assert.equal(flow.safe, 100);
  assert.equal(flow.events.filter((e) => e.kind === 'bill' && e.date.startsWith('2026-10')).length, 0);
});

test('no balance means no timeline yet', () => {
  assert.equal(cashflow({ shifts: [], bills: [], settings }, '2026-10-17'), null);
});

test('cash from a shift logged after the balance on the same day is added', () => {
  const s = { ...settings, balance: 100, balanceDate: '2026-10-17', balanceAt: 1000 };
  const before = { ...shift('2026-10-17', 0, 40), createdAt: 500 };
  const after = { ...shift('2026-10-17', 0, 60), createdAt: 2000 };
  const flow = cashflow({ shifts: [before, after], bills: [], settings: s }, '2026-10-17');
  assert.equal(flow.now, 160);
});

test('a paycheck that has landed adds to the balance', () => {
  const shifts = [shift('2026-10-13', 300)];
  const flow = cashflow({ shifts, bills: [], settings: { ...settings, balance: 100, balanceDate: '2026-10-19' } }, '2026-10-23');
  const pay = flow.events.find((e) => e.kind === 'pay' && e.date === '2026-10-23');
  assert.ok(pay.amount > 0);
  assert.equal(flow.now, 100 + pay.amount);
});

const rent = (extra = {}) => ({ id: 'r', name: 'Rent', amount: 1612.15, repeat: 'monthly', dueDay: 1, lateDay: 5, lateFee: 50, ...extra });
const base = { ...settings, balance: 2000, balanceDate: '2026-11-30', balanceAt: 1000 };

test('unpaid rent in its window does not lower the balance yet, but counts against safe to spend on the last no-fee day', () => {
  const flow = cashflow({ shifts: [], bills: [rent()], settings: base }, '2026-12-02');
  assert.equal(flow.now, 2000);
  const e = flow.events.find((x) => x.label === 'Rent');
  assert.equal(e.date, '2026-12-04');
});

test('pressing Paid takes the amount off the balance on the day paid', () => {
  const b = rent({ payments: { '2026-12': { date: '2026-12-02', amount: 1612.15, at: 2000 } } });
  const flow = cashflow({ shifts: [], bills: [b], settings: base }, '2026-12-02');
  assert.equal(flow.now, 2000 - 1612.15);
  assert.equal(flow.events.filter((x) => x.label === 'Rent' && x.date.startsWith('2026-12')).length, 1);
});

test('rent paid after the 4th is expected tomorrow, not in the past', () => {
  const flow = cashflow({ shifts: [], bills: [rent()], settings: base }, '2026-12-06');
  assert.equal(flow.events.find((x) => x.label === 'Rent').date, '2026-12-07');
  assert.equal(flow.now, 2000);
});

test('unpaid rent due on payday still comes out of safe to spend', () => {
  // Week of 11/24 is paid Fri 12/4, the same day as the last no-fee day for rent.
  const shifts = [shift('2026-11-24', 900)];
  const b = rent({ amount: 1614.64 });
  const flow = cashflow({ shifts, bills: [b], settings: { ...base, balance: 1804.06 } }, '2026-12-01');
  assert.equal(flow.nextPayday, '2026-12-04');
  assert.equal(flow.now, 1804.06);
  assert.equal(Math.round(flow.safe * 100) / 100, Math.round((1804.06 - 1614.64) * 100) / 100);
});
