-- Luoro JS, Operations: BOM teachers and cook, one cash voucher per month, July 2024 to
-- June 2026, KSh 50,000 to PER (five teachers at 9,000, cook at 5,000).
-- Neon SQL Editor, one step at a time. Step 4 is the same as in post-watchman-salary.sql.

-- STEP 1 (read only). Every row should say "ready" or "already paid - skip".
with book as (
  select a.id, s.org_id, s.name as school from accounts a join schools s on s.id = a.school_id
  where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
),
months as (
  select d::date as month, (d + interval '1 month' - interval '1 day')::date as pay_date
  from generate_series('2024-07-01'::date, '2026-06-01'::date, interval '1 month') d
),
per as (
  select p.id, p.month, p.status, p.financial_year_id, fy.account_id from periods p
  join financial_years fy on fy.id = p.financial_year_id where fy.account_id in (select id from book)
),
paid as (
  select distinct date_trunc('month', t.date)::date as month from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and t.particulars ilike 'BOM TEACHERS%'
)
select to_char(m.month, 'FMMonth YYYY') as month, m.pay_date,
  case when per.id is null then 'NO YEAR - open it in the app'
       when paid.month is not null then 'already paid - skip'
       when per.status = 'closed' then 'CLOSED - reopen it'
       else 'ready' end as status,
  (select school from book limit 1) as school,
  (select code || ' ' || name from vote_heads where account_id = per.account_id
     and (upper(code) = 'PER' or name ilike 'personal emolument%') order by (upper(code) = 'PER') desc limit 1) as vote_head
from months m left join per on per.month = m.month left join paid on paid.month = m.month
order by m.month;

-- STEP 2 (read only). Days the cash box would go short. Should return no rows.
with book as (
  select a.id from accounts a join schools s on s.id = a.school_id
  where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
),
months as (
  select d::date as month, (d + interval '1 month' - interval '1 day')::date as pay_date
  from generate_series('2024-07-01'::date, '2026-06-01'::date, interval '1 month') d
),
per as (
  select p.id, p.month, p.status, p.financial_year_id, fy.account_id from periods p
  join financial_years fy on fy.id = p.financial_year_id where fy.account_id in (select id from book)
),
paid as (
  select distinct date_trunc('month', t.date)::date as month from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and t.particulars ilike 'BOM TEACHERS%'
),
todo as (
  select m.pay_date, per.financial_year_id as fy from months m join per on per.month = m.month
  where per.status = 'open' and m.month not in (select month from paid)
),
moves as (
  select per.financial_year_id as fy, t.date,
    case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
      else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end as eff
  from transactions t join per on per.id = t.period_id
),
days as (select fy, date from moves union select fy, pay_date from todo),
bal as (
  select d.date, fy.opening_cash + coalesce((select sum(eff) from moves x where x.fy = d.fy and x.date <= d.date), 0) as before,
    5000000 * (select count(*) from todo x where x.fy = d.fy and x.pay_date <= d.date) as salaries
  from days d join financial_years fy on fy.id = d.fy
)
select date, round(before / 100.0, 2) as cash_before, round((before - salaries) / 100.0, 2) as cash_after
from bal where salaries > 0 and before - salaries < 0 order by date;

-- STEP 3 (writes). Posts into every year whose book is open. Does nothing while any month is closed.
with book as (
  select a.id, s.org_id from accounts a join schools s on s.id = a.school_id
  where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
),
months as (
  select d::date as month, (d + interval '1 month' - interval '1 day')::date as pay_date
  from generate_series('2024-07-01'::date, '2026-06-01'::date, interval '1 month') d
),
per as (
  select p.id, p.month, p.status, fy.account_id from periods p
  join financial_years fy on fy.id = p.financial_year_id where fy.account_id in (select id from book)
),
paid as (
  select distinct date_trunc('month', t.date)::date as month from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and t.particulars ilike 'BOM TEACHERS%'
),
head as (
  select distinct on (account_id) account_id, id, code from vote_heads where account_id in (select id from book)
    and (upper(code) = 'PER' or name ilike 'personal emolument%') order by account_id, (upper(code) = 'PER') desc
),
who as (
  select user_id from memberships where org_id = (select org_id from book limit 1) order by (role = 'owner') desc, created_at limit 1
),
todo as (
  select gen_random_uuid() as id, per.id as period_id, m.pay_date, head.id as head_id, head.code,
    'Being payment for salaries for ' || to_char(m.month, 'FMMonth YYYY') || ': BOM teachers Maurine Owino 9,000, Irene Auma 9,000, Collins Onyango 9,000, Sammy Erick 9,000, Collins Odoyo 9,000; cook Beatrice Odoyo 5,000' as narration
  from months m join per on per.month = m.month join head on head.account_id = per.account_id
  where m.month not in (select month from paid)
    and not exists (select 1 from months m2 join per p2 on p2.month = m2.month
                    where p2.status = 'closed' and m2.month not in (select month from paid))
),
ins as (
  insert into transactions (id, period_id, date, kind, particulars, narration, cash, bank, created_by)
  select id, period_id, pay_date, 'payment', 'BOM TEACHERS AND COOK', narration, 5000000, 0, (select user_id from who) from todo
  returning id
),
alloc as (
  insert into allocations (transaction_id, vote_head_id, amount)
  select id, head_id, 5000000 from todo returning id
)
insert into audit_log (org_id, user_id, action, entity, entity_id, after)
select (select org_id from book limit 1), (select user_id from who), 'create', 'transaction', todo.id,
  json_build_object('id', todo.id, 'date', todo.pay_date, 'kind', 'payment', 'particulars', 'BOM TEACHERS AND COOK',
    'narration', todo.narration, 'cash', 5000000, 'bank', 0,
    'allocations', json_build_array(json_build_object('voteHeadCode', todo.code, 'amount', 5000000)))::text
from todo
returning entity_id as posted;


-- RAISE A (read only). Teachers at 9,000 instead of 7,000 on vouchers already posted at 40,000:
-- days the extra 10,000 a month would leave the cash box short. Should return no rows.
with book as (
  select a.id from accounts a join schools s on s.id = a.school_id
  where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
),
per as (
  select p.id, p.status, p.financial_year_id as fy from periods p
  join financial_years f on f.id = p.financial_year_id where f.account_id in (select id from book)
),
moves as (
  select per.fy, t.date,
    case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
      else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end as eff
  from transactions t join per on per.id = t.period_id
),
todo as (
  select per.fy, t.date from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and t.particulars = 'BOM TEACHERS AND COOK' and t.cash = 4000000 and per.status = 'open'
),
bal as (
  select d.date, f.opening_cash + coalesce((select sum(eff) from moves x where x.fy = d.fy and x.date <= d.date), 0) as before,
    1000000 * (select count(*) from todo x where x.fy = d.fy and x.date <= d.date) as extra
  from (select distinct fy, date from moves) d join financial_years f on f.id = d.fy
)
select date, round(before / 100.0, 2) as cash_before, round((before - extra) / 100.0, 2) as cash_after
from bal where extra > 0 and before - extra < 0 order by date;

-- RAISE B (writes). Amends those vouchers to 50,000, as an amendment in the app would.
with fix as (
  select t.id, t.date, t.narration as old_narration, a.id as alloc_id, s.org_id,
    replace(replace(replace(replace(replace(t.narration,
      'Maurine Owino 7,000', 'Maurine Owino 9,000'), 'Irene Auma 7,000', 'Irene Auma 9,000'),
      'Collins Onyango 7,000', 'Collins Onyango 9,000'), 'Sammy Erick 7,000', 'Sammy Erick 9,000'),
      'Collins Odoyo 7,000', 'Collins Odoyo 9,000') as new_narration
  from transactions t join periods p on p.id = t.period_id
  join financial_years f on f.id = p.financial_year_id
  join accounts ac on ac.id = f.account_id join schools s on s.id = ac.school_id
  join allocations a on a.transaction_id = t.id
  where s.name ilike '%luoro%' and ac.type = 'OPERATIONS' and ac.archived_at is null
    and t.kind = 'payment' and t.particulars = 'BOM TEACHERS AND COOK' and t.cash = 4000000 and p.status = 'open'
),
upd as (update transactions t set cash = 5000000, narration = fix.new_narration from fix where t.id = fix.id returning t.id),
upa as (update allocations a set amount = 5000000 from fix where a.id = fix.alloc_id returning a.id)
insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
select fix.org_id,
  (select user_id from memberships where org_id = fix.org_id order by (role = 'owner') desc, created_at limit 1),
  'update', 'transaction', fix.id,
  json_build_object('cash', 4000000, 'narration', fix.old_narration)::text,
  json_build_object('cash', 5000000, 'narration', fix.new_narration)::text
from fix
returning entity_id as amended;
