// "Export for Claude": a bundle of files that tells Claude's Personal Finance chat what the bank can't see.
// Pure functions (no DOM) so they are easy to test.
import { shiftNet, shiftHours, shiftTaxable, weekSummary, weekStartOf, addDays, parseDate, sum } from './calc.js';
import { marginalRate } from './tax.js';
import { paydayFor, cashflow, cautiousCheck } from './cashflow.js';
import { monthlyCost, nextDue, goalSaved } from './budget.js';

const r2 = (n) => Math.round(n * 100) / 100;
const $ = (n) => `$${r2(n).toFixed(2)}`;
const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (rows) => rows.map((r) => r.map(q).join(',')).join('\n') + '\n';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const day = (iso) => DAYS[parseDate(iso).getDay()];

// Every shift ever logged, one row each.
export function shiftsCsv(state) {
  const { shifts, settings } = state;
  const rows = [['Date', 'Weekday', 'Role', 'Start', 'End', 'Hours', 'Hourly pay', 'Credit tips', 'Cash tips',
    'Tip-out', 'Net pay (cash tips included)', 'Paid through payroll', 'Pay week starts', 'Expected paycheck date']];
  for (const s of [...shifts].sort((a, b) => a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || ''))) {
    const wk = weekStartOf(s.date, settings.weekStart);
    rows.push([s.date, day(s.date), s.role || 'Server', s.start || '', s.end || '', r2(shiftHours(s)),
      r2(s.hourly), r2(s.credit), r2(s.cash), r2(s.tipout), r2(shiftNet(s)),
      r2(shiftTaxable(s, settings.cashDeclared)), wk, paydayFor(wk, settings.payday)]);
  }
  return csv(rows);
}

// One row per pay week with the estimated withholding and check, to compare with real deposits.
export function weeksCsv(state) {
  const { shifts, settings } = state;
  const rows = [['Pay week starts', 'Pay week ends', 'Expected paycheck date', 'Shifts', 'Hours', 'Hourly pay',
    'Credit tips', 'Cash tips', 'Tip-out', 'Net pay (cash tips included)', 'Paid through payroll',
    'Federal tax', 'Social Security', 'Medicare', 'NY State tax', 'NYC tax', 'NY Paid Family Leave', 'NY disability',
    'Other deductions', 'Total withheld', 'Estimated deposited check', 'Tax rate on next dollar']];
  if (shifts.length) {
    const dates = shifts.map((s) => s.date).sort();
    for (let w = weekStartOf(dates[0], settings.weekStart); w <= dates[dates.length - 1]; w = addDays(w, 7)) {
      const wk = weekSummary(shifts, w, settings);
      if (!wk.shifts.length) continue;
      const l = wk.withholding.lines;
      rows.push([w, wk.end, paydayFor(w, settings.payday), wk.shifts.length, r2(wk.hours),
        r2(sum(wk.shifts, (s) => s.hourly)), r2(sum(wk.shifts, (s) => s.credit)), r2(wk.cash),
        r2(sum(wk.shifts, (s) => s.tipout)), r2(wk.net), r2(wk.taxable),
        l.federal, l.socialSecurity, l.medicare, l.newYorkState, l.newYorkCity, l.paidFamilyLeave, l.disability,
        l.other, wk.withholding.total, r2(wk.check),
        `${(marginalRate(wk.taxable, { nyc: settings.nyc }) * 100).toFixed(1)}%`]);
    }
  }
  return csv(rows);
}

// Totals for the calendar year of todayIso.
export function yearToDate(state, todayIso) {
  const { shifts, settings } = state;
  const year = todayIso.slice(0, 4);
  const mine = shifts.filter((s) => s.date.startsWith(year));
  const weeks = new Map();
  for (const s of mine) weeks.set(weekStartOf(s.date, settings.weekStart), 1);
  let withheld = 0, check = 0;
  for (const w of weeks.keys()) {
    const wk = weekSummary(shifts, w, settings);
    withheld += wk.withholding.total;
    check += wk.check;
  }
  return {
    year, shifts: mine.length, weeks: weeks.size, hours: r2(sum(mine, shiftHours)),
    hourly: r2(sum(mine, (s) => s.hourly)), credit: r2(sum(mine, (s) => s.credit)), cash: r2(sum(mine, (s) => s.cash)),
    tipout: r2(sum(mine, (s) => s.tipout)), net: r2(sum(mine, shiftNet)),
    taxable: r2(sum(mine, (s) => shiftTaxable(s, settings.cashDeclared))),
    withheld: r2(withheld), check: r2(check),
  };
}

// The share of each extra dollar that is withheld at a few weekly pay levels, from the app's own tax tables.
function bracketTable(settings) {
  return [400, 800, 1200, 1600, 2000, 2400, 3000].map((g) => {
    const rate = marginalRate(g, { nyc: settings.nyc, otherDeductions: 0 });
    return `| ${$(g)} | ${(rate * 100).toFixed(0)}% | ${$(g * (1 - rate))} |`;
  }).join('\n');
}

export function summaryMd(state, todayIso) {
  const { shifts, bills, goals, settings } = state;
  const ytd = yearToDate(state, todayIso);
  const flow = cashflow(state, todayIso, 5);
  const current = weekStartOf(todayIso, settings.weekStart);

  const recent = [];
  for (let w = addDays(current, -7 * 11); w <= current; w = addDays(w, 7)) {
    const wk = weekSummary(shifts, w, settings);
    if (!wk.shifts.length) continue;
    recent.push(`| ${w} | ${paydayFor(w, settings.payday)} | ${r2(wk.hours)} | ${$(wk.net - wk.cash)} | ${$(wk.cash)} | ${$(wk.taxable)} | ${$(wk.withholding.total)} | ${$(wk.check)}${wk.end >= todayIso ? ' (week not over)' : ''} |`);
  }

  const upcoming = (flow?.events ?? []).filter((e) => e.date > todayIso);
  const billLines = bills.map((b) => `- ${b.name}: ${$(b.amount)} ${b.repeat}${b.repeat === 'monthly' ? `, due day ${b.dueDay}, next due ${nextDue(b, todayIso)}` : ''}${b.autopay ? ', autopay' : ''}`);
  const goalLines = goals.map((g) => `- ${g.name}: ${$(goalSaved(g))} saved of ${$(g.target)}${g.targetDate ? ` by ${g.targetDate}` : ''}`);
  const pct = (n) => `${+(n * 100).toFixed(2)}%`;

  return `# Income summary for Claude Personal Finance
Generated ${todayIso} from my own budgeting app (all numbers are from the app, not the bank).

## Who I am and how I get paid
- I'm a tipped restaurant server in New York City (single filer). Wages and credit-card tips go through payroll and are paid by direct deposit on ${DAYS[settings.payday]}s.
- A pay week runs ${DAYS[settings.weekStart]} through ${DAYS[(settings.weekStart + 6) % 7]}. A week's work is paid on the first ${DAYS[settings.payday]} after the week ends.
- Hourly wage: ${$(settings.wage)} as a server, ${$(settings.trainerWage)} when training someone.
- **Tip-out:** I tip out ${pct(settings.tipoutRate)} of all my tips (credit + cash) every shift. It comes out of the credit tips on my check; I keep all my cash tips.
- **Cash tips never go through the bank.** I keep them and deposit some into my account later (ATM or deposit), so a bank deposit labeled cash is usually money I already counted here. Please don't double-count it as new income.
- My paycheck swings a lot from week to week because tips do. Please plan from my real weekly numbers, not an average.

## How my taxes and deductions work
My employer withholds from each weekly check. The app estimates it the same way (checked against a real pay stub, within pennies):
- **Federal income tax:** IRS Pub 15-T 2026 percentage method, single. Each week's pay is treated as if I earned that amount all year (weekly pay x 52, minus $8,600), so a big week is withheld at a higher rate than a slow week.
- **New York State income tax:** NYS-50-T-NYS weekly method, single, with the weekly allowance of $142.30. NYS rates also step up as the week's pay goes up.
- **New York City income tax:** about 3.9% (an approximation).
- **FICA:** Social Security 6.2% (up to $184,500 a year) and Medicare 1.45%.
- **NY Paid Family Leave:** 0.432% of pay. **NY disability (SDI):** $0.60 a week.
- **Other deductions:** ${$(settings.otherDeductions)} per check.
- **What counts as taxable pay:** wages + credit tips after tip-out + the cash tips I declare (I declare ${pct(settings.cashDeclared)} of them). Payroll withholds tax on declared cash tips too, and that money is taken out of my credit-tip check, because the cash itself never touches payroll.

**The tax rate changes week to week.** Because each week is annualized, the share withheld on my next dollar goes up with the week's total pay (roughly, after tip-out):

| Taxable pay in the week | Withheld on the next $1 (all taxes incl. FICA) | Kept from the next $1 |
|---|---|---|
${bracketTable(settings)}

(Withholding is only an estimate of the real tax. A high-pay week is over-withheld and part of it comes back when I file. FICA is a real tax and does not come back.)

## Year to date (${ytd.year}, ${ytd.weeks} pay weeks, ${ytd.shifts} shifts)
- Hours worked: ${ytd.hours}
- Hourly wages: ${$(ytd.hourly)}
- Credit tips: ${$(ytd.credit)}
- Cash tips: ${$(ytd.cash)}
- Tip-out paid: ${$(ytd.tipout)}
- Net pay before tax (wages + all tips - tip-out): ${$(ytd.net)}
- Pay that goes through payroll: ${$(ytd.taxable)}
- Estimated total withheld: ${$(ytd.withheld)}
- Estimated deposits in my bank from paychecks: ${$(ytd.check)}

## Recent weeks (estimates)
| Pay week starts | Paycheck date | Hours | Wages + credit tips after tip-out | Cash tips | Paid through payroll | Est. withheld | Est. deposited check |
|---|---|---|---|---|---|---|---|
${recent.join('\n') || '| (no shifts yet) | | | | | | | |'}

## Cash and what's coming
- Bank + cash I told the app I have (as of ${settings.balanceDate ?? 'never set'}): ${flow ? `${$(settings.balance)}. The app now estimates ${$(flow.now)} after adding cash tips and paychecks since then.` : 'not set'}
- A cautious weekly check (average of my 3 lowest recent weeks): ${$(cautiousCheck(shifts, settings, todayIso))}
${flow ? `- Safe to spend before the next paycheck: ${$(flow.safe)} (the lowest my balance gets before ${flow.nextPayday})` : ''}
${upcoming.length ? `\nNext 5 weeks (money in and out, running balance):\n${upcoming.map((e) => `- ${e.date} ${e.label}${e.estimate ? ' (estimate)' : ''}: ${e.amount < 0 ? '-' : '+'}${$(Math.abs(e.amount))} -> balance ${$(e.balance)}`).join('\n')}` : ''}

## Bills I track (${$(sum(bills, monthlyCost))} a month in total)
${billLines.join('\n') || '- none entered'}

## Goals
${goalLines.join('\n') || '- none entered'}

## Files in this export
- shifts.csv: every shift in the app's history (hours, wages, credit tips, cash tips, tip-out, expected paycheck date).
- weeks.csv: one row per pay week with the estimated withholding by tax and the estimated deposited check, to compare with my real deposits.
- data.json: all of the above in one file.

Please use it to: predict each Friday's deposit, compare it to what actually hit my bank, treat cash tips as income that is not in the bank until I deposit it, and plan around my ups and downs.
`;
}

export function dataJson(state, todayIso) {
  const { shifts, bills, goals, settings } = state;
  const flow = cashflow(state, todayIso, 5);
  return JSON.stringify({
    as_of: todayIso,
    settings: {
      week_starts: DAYS[settings.weekStart], payday: DAYS[settings.payday], nyc_resident: settings.nyc,
      server_wage: settings.wage, trainer_wage: settings.trainerWage, tipout_rate: settings.tipoutRate,
      cash_tips_declared: settings.cashDeclared, other_deductions_per_check: settings.otherDeductions,
    },
    year_to_date: yearToDate(state, todayIso),
    cash_and_bank: { entered_balance: settings.balance, entered_on: settings.balanceDate, estimated_now: flow ? r2(flow.now) : null },
    safe_to_spend: flow ? r2(flow.safe) : null,
    forecast_5wk: (flow?.events ?? []).filter((e) => e.date > todayIso)
      .map((e) => ({ date: e.date, label: e.label, amount: r2(e.amount), balance_after: r2(e.balance), estimate: !!e.estimate })),
    bills: bills.map((b) => ({ name: b.name, amount: b.amount, repeat: b.repeat, due_day: b.dueDay ?? null, autopay: !!b.autopay })),
    goals: goals.map((g) => ({ name: g.name, target: g.target, saved: goalSaved(g), target_date: g.targetDate ?? null })),
    shifts: shifts.map((s) => ({
      date: s.date, role: s.role || 'Server', start: s.start, end: s.end, hours: r2(shiftHours(s)),
      hourly: r2(s.hourly), credit_tips: r2(s.credit), cash_tips: r2(s.cash), tipout: r2(s.tipout),
    })).sort((a, b) => a.date.localeCompare(b.date)),
  }, null, 1);
}

// The files, ready to share or download.
// stable: fixed file names (no date) so each save to Google Drive replaces the same files.
export function exportFiles(state, todayIso, stable = false) {
  const tag = stable ? '' : `-${todayIso}`;
  return [
    { name: `income-summary${tag}.md`, type: 'text/markdown', text: summaryMd(state, todayIso) },
    { name: `shifts${tag}.csv`, type: 'text/csv', text: shiftsCsv(state) },
    { name: `weeks${tag}.csv`, type: 'text/csv', text: weeksCsv(state) },
    { name: `data${tag}.json`, type: 'application/json', text: dataJson(state, todayIso) },
  ];
}
