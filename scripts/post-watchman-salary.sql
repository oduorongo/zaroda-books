-- Luoro Junior School, Operations: watchman salary, KSh 5,000 cash, last day of
-- each month, October 2022 to June 2026, charged to PER. 2022/23 starts in October:
-- there was not enough cash for July to September 2022. For the Neon SQL Editor.
-- Paste and run one step at a time.

-- STEP 1 (read only). Every row should say "ready" or "already paid - skip".
with book as (
  select a.id, s.org_id, s.name as school from accounts a join schools s on s.id = a.school_id
  where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
),
months as (
  select d::date as month, (d + interval '1 month' - interval '1 day')::date as pay_date
  from generate_series('2022-10-01'::date, '2026-06-01'::date, interval '1 month') d
),
per as (
  select p.id, p.month, p.status, p.financial_year_id, fy.account_id from periods p
  join financial_years fy on fy.id = p.financial_year_id where fy.account_id in (select id from book)
),
paid as (
  select distinct date_trunc('month', t.date)::date as month from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and t.particulars ilike '%obiero%'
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
  from generate_series('2022-10-01'::date, '2026-06-01'::date, interval '1 month') d
),
per as (
  select p.id, p.month, p.status, p.financial_year_id, fy.account_id from periods p
  join financial_years fy on fy.id = p.financial_year_id where fy.account_id in (select id from book)
),
paid as (
  select distinct date_trunc('month', t.date)::date as month from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and t.particulars ilike '%obiero%'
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
    500000 * (select count(*) from todo x where x.fy = d.fy and x.pay_date <= d.date) as salaries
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
  from generate_series('2022-10-01'::date, '2026-06-01'::date, interval '1 month') d
),
per as (
  select p.id, p.month, p.status, fy.account_id from periods p
  join financial_years fy on fy.id = p.financial_year_id where fy.account_id in (select id from book)
),
paid as (
  select distinct date_trunc('month', t.date)::date as month from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and t.particulars ilike '%obiero%'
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
    'Being payment for watchman salary for ' || to_char(m.month, 'FMMonth YYYY') as narration
  from months m join per on per.month = m.month join head on head.account_id = per.account_id
  where m.month not in (select month from paid)
    and not exists (select 1 from months m2 join per p2 on p2.month = m2.month
                    where p2.status = 'closed' and m2.month not in (select month from paid))
),
ins as (
  insert into transactions (id, period_id, date, kind, particulars, narration, cash, bank, created_by)
  select id, period_id, pay_date, 'payment', 'JOSHUA OBIERO', narration, 500000, 0, (select user_id from who) from todo
  returning id
),
alloc as (
  insert into allocations (transaction_id, vote_head_id, amount)
  select id, head_id, 500000 from todo returning id
)
insert into audit_log (org_id, user_id, action, entity, entity_id, after)
select (select org_id from book limit 1), (select user_id from who), 'create', 'transaction', todo.id,
  json_build_object('id', todo.id, 'date', todo.pay_date, 'kind', 'payment', 'particulars', 'JOSHUA OBIERO',
    'narration', todo.narration, 'cash', 500000, 'bank', 0,
    'allocations', json_build_array(json_build_object('voteHeadCode', todo.code, 'amount', 500000)))::text
from todo
returning entity_id as posted;

-- STEP 4 (writes). Voucher numbers 1..N per financial year in date order, as the app does.
with book as (
  select a.id, s.org_id from accounts a join schools s on s.id = a.school_id
  where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
),
seq as (
  select t.id, p.financial_year_id as fy, t.vr_no as old_no,
    (row_number() over (partition by p.financial_year_id order by t.date, t.created_at, t.id))::text as new_no
  from transactions t join periods p on p.id = t.period_id
  join financial_years f on f.id = p.financial_year_id
  where f.account_id in (select id from book) and t.kind = 'payment'
),
moved as (select * from seq where old_no is distinct from new_no),
upd as (update transactions t set vr_no = m.new_no from moved m where t.id = m.id returning t.id)
insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
select (select org_id from book limit 1),
  (select user_id from memberships where org_id = (select org_id from book limit 1) order by (role = 'owner') desc, created_at limit 1),
  'voucher.resequenced', 'financial_year', fy,
  json_agg(json_build_object('id', id, 'vrNo', old_no) order by new_no::int)::text,
  json_agg(json_build_object('id', id, 'vrNo', new_no) order by new_no::int)::text
from moved group by fy
returning entity_id as year_renumbered;
