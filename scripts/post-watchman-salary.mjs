/**
 * One-off entry. Luoro Junior School, Operations account: the watchman's
 * salary, KSh 5,000 in cash, paid on the last day of every month from
 * July 2023 to June 2026, charged to PER. Each payment gets its voucher
 * number the way the app gives one, so they print from Payments like any other.
 *
 * Months that already hold a payment to Obiero are skipped, so it is safe to
 * run twice. Nothing is written while any month it needs is closed, or while
 * the cash box would go short on a day it was not short before.
 *
 *   node --env-file=.env scripts/post-watchman-salary.mjs          (preview)
 *   node --env-file=.env scripts/post-watchman-salary.mjs --apply  (write)
 */
import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const SCHOOL = "%luoro%";
const PAYEE = "JOSHUA OBIERO";
const HEAD = "PER";
const AMOUNT = 500000; // cents: KSh 5,000
const FROM = "2023-07";
const TO = "2026-06";

const sql = neon(process.env.DATABASE_URL);
const apply = process.argv.includes("--apply");
const kes = (c) => (Number(c) / 100).toLocaleString("en-KE", { minimumFractionDigits: 2 });
const stop = (msg) => { console.log(msg); process.exit(1); };

const books = await sql`
  select a.id, a.name, a.type, s.name as school, s.org_id
  from accounts a join schools s on s.id = a.school_id
  where s.name ilike ${SCHOOL} and a.type = 'OPERATIONS' and a.archived_at is null
`;
if (books.length !== 1) {
  stop(books.length
    ? `More than one Operations book matches:\n${books.map((b) => `  ${b.school} — ${b.name}`).join("\n")}`
    : "No Operations book found for a school named like Luoro.");
}
const book = books[0];
console.log(`${book.school} — ${book.name}\n`);

const [head] = await sql`
  select id, code, name from vote_heads
  where account_id = ${book.id} and (upper(code) = ${HEAD} or name ilike 'personal emolument%')
  order by (upper(code) = ${HEAD}) desc limit 1
`;
if (!head) stop(`No ${HEAD} (Personal Emoluments) vote head in this book. Add it under Vote heads first.`);

const [owner] = await sql`
  select user_id from memberships where org_id = ${book.org_id}
  order by (role = 'owner') desc, created_at limit 1
`;

const months = [];
for (let [y, m] = FROM.split("-").map(Number); `${y}-${String(m).padStart(2, "0")}` <= TO; m === 12 ? (y++, m = 1) : m++) {
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const name = new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  months.push({ month: `${y}-${String(m).padStart(2, "0")}-01`, date: `${y}-${String(m).padStart(2, "0")}-${last}`, label: `${name} ${y}` });
}

const periods = await sql`
  select p.id, to_char(p.month, 'YYYY-MM-DD') as month, p.status, fy.id as fy_id, fy.label, fy.opening_cash
  from periods p join financial_years fy on fy.id = p.financial_year_id
  where fy.account_id = ${book.id}
`;
const byMonth = new Map(periods.map((p) => [p.month, p]));

const already = new Set((await sql`
  select to_char(date_trunc('month', t.date), 'YYYY-MM-DD') as month
  from transactions t join periods p on p.id = t.period_id
  join financial_years fy on fy.id = p.financial_year_id
  where fy.account_id = ${book.id} and t.kind = 'payment' and t.particulars ilike '%obiero%'
`).map((r) => r.month));

const missing = [], closed = [], todo = [];
for (const m of months) {
  const p = byMonth.get(m.month);
  if (!p) missing.push(m.label);
  else if (already.has(m.month)) console.log(`skip  ${m.label.padEnd(15)} already paid to Obiero`);
  else if (p.status === "closed") closed.push(m.label);
  else todo.push({ ...m, period: p });
}
if (missing.length) stop(`\nThese months have no financial year in the book yet: ${missing.join(", ")}.\nOpen the year in the app first.`);
if (closed.length) stop(`\nReopen these months first, then run this again:\n  ${closed.join("\n  ")}`);
if (!todo.length) { console.log("\nNothing to post."); process.exit(0); }

// Cash in hand, before and after, on every day of each year touched.
const years = [...new Map(todo.map((t) => [t.period.fy_id, t.period])).values()];
const short = [];
for (const fy of years) {
  const rows = await sql`
    select to_char(t.date, 'YYYY-MM-DD') as date, t.kind, t.cash, t.contra_from, t.contra_to
    from transactions t join periods p on p.id = t.period_id
    where p.financial_year_id = ${fy.fy_id}
  `;
  const effect = (t) => t.kind === "receipt" ? Number(t.cash)
    : t.kind === "payment" ? -Number(t.cash)
      : (t.contra_to === "cash" ? Number(t.cash) : 0) - (t.contra_from === "cash" ? Number(t.cash) : 0);
  const added = todo.filter((t) => t.period.fy_id === fy.fy_id).map((t) => ({ date: t.date, kind: "payment", cash: AMOUNT }));
  const dates = [...new Set([...rows, ...added].map((t) => t.date))].sort();
  const at = (list, d) => Number(fy.opening_cash) + list.filter((t) => t.date <= d).reduce((a, t) => a + effect(t), 0);
  for (const d of dates) {
    const before = at(rows, d), after = at([...rows, ...added], d);
    if (after < 0 && after < before) short.push(`${d}  cash in hand would be ${kes(after)}`);
  }
}

for (const t of todo) console.log(`post  ${t.label.padEnd(15)} ${t.date}  ${HEAD}  ${kes(AMOUNT)}  cash`);
console.log(`\n${todo.length} payment(s), KSh ${kes(AMOUNT * todo.length)} in all, to ${head.code} ${head.name}.`);

if (short.length) {
  stop(`\nThe cash box would go short (enter the cash drawn from the bank for these salaries first):\n  ${short.join("\n  ")}`);
}
if (!apply) { console.log("\nPreview only. Re-run with --apply to write the payments."); process.exit(0); }

for (const t of todo) {
  const id = randomUUID();
  const narration = `Being payment for watchman salary for ${t.label}`;
  const txn = { id, date: t.date, kind: "payment", particulars: PAYEE, narration, cash: AMOUNT, bank: 0, allocations: [{ voteHeadCode: head.code, amount: AMOUNT }] };
  await sql.transaction([
    sql`insert into transactions (id, period_id, date, kind, particulars, narration, cash, bank, created_by)
        values (${id}, ${t.period.id}, ${t.date}, 'payment', ${PAYEE}, ${narration}, ${AMOUNT}, 0, ${owner.user_id})`,
    sql`insert into allocations (transaction_id, vote_head_id, amount) values (${id}, ${head.id}, ${AMOUNT})`,
    sql`insert into audit_log (org_id, user_id, action, entity, entity_id, after)
        values (${book.org_id}, ${owner.user_id}, 'create', 'transaction', ${id}, ${JSON.stringify(txn)})`,
  ]);
  console.log(`posted ${t.label}`);
}

// Voucher numbers run 1..N per year in date order, as src/domain/voucher-numbers.ts.
for (const fy of years) {
  const pays = await sql`
    select t.id, t.vr_no from transactions t join periods p on p.id = t.period_id
    where p.financial_year_id = ${fy.fy_id} and t.kind = 'payment'
    order by t.date, t.created_at, t.id
  `;
  const moves = pays.map((p, i) => ({ id: p.id, from: p.vr_no, to: String(i + 1) })).filter((m) => m.from !== m.to);
  if (!moves.length) continue;
  await sql.transaction([
    ...moves.map((m) => sql`update transactions set vr_no = ${m.to} where id = ${m.id}`),
    sql`insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
        values (${book.org_id}, ${owner.user_id}, 'voucher.resequenced', 'financial_year', ${fy.fy_id},
                ${JSON.stringify(moves.map((m) => ({ id: m.id, vrNo: m.from })))},
                ${JSON.stringify(moves.map((m) => ({ id: m.id, vrNo: m.to })))})`,
  ]);
  console.log(`${fy.label}: ${moves.length} voucher number(s) set`);
}

console.log("\nDone. Print them from Payments > Download vouchers in a date range.");
