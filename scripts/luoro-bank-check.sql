-- Read only. LUORO JUNIOR SCHOOL and LUORO PRIMARY (Peter Oduor Ongo), Operations: every year's bank balance,
-- whether its opening bank equals last year's closing bank, and the first day the bank went below zero
-- with the entries that took it there.
with fy as (
  select f.id, f.label, f.starts_on, f.opening_bank, s.name as school
  from financial_years f join accounts a on a.id = f.account_id join schools s on s.id = a.school_id join orgs o on o.id = s.org_id
  where s.name in ('LUORO JUNIOR SCHOOL', 'LUORO PRIMARY') and o.name = 'Peter Oduor Ongo' and a.type = 'OPERATIONS' and a.archived_at is null
),
tx as (
  select f.id as fy, t.date, t.created_at, t.id, t.kind, t.particulars, t.vr_no,
    case t.kind when 'receipt' then t.bank when 'payment' then -t.bank
      else case when t.contra_to = 'bank' then t.bank else -t.bank end end as eff
  from transactions t join periods p on p.id = t.period_id join fy f on f.id = p.financial_year_id
),
run as (
  select tx.*, f.opening_bank + sum(eff) over (partition by tx.fy order by tx.date, tx.created_at, tx.id) as bal from tx join fy f on f.id = tx.fy
),
first_neg as (
  select distinct on (fy) fy, date, bal from run where bal < 0 order by fy, date, created_at, id
),
yr as (
  select f.school, f.label, f.starts_on, f.opening_bank, f.opening_bank + coalesce((select sum(eff) from tx where tx.fy = f.id), 0) as closing_bank,
    (select min(bal) from run where run.fy = f.id) as lowest, f.id
  from fy f
)
select y.school, y.label as year,
  round(y.opening_bank / 100.0, 2) as opening_bank,
  round(lag(y.closing_bank) over (partition by y.school order by y.starts_on) / 100.0, 2) as last_year_closing_bank,
  round(y.closing_bank / 100.0, 2) as closing_bank,
  round(least(y.lowest, y.opening_bank) / 100.0, 2) as lowest_bank,
  n.date as first_below_zero,
  (select string_agg(coalesce(r.vr_no, '-') || ' ' || r.kind || ' ' || r.particulars || ' ' || to_char(r.eff / 100.0, 'FMS999,999,990.00'), '; ' order by r.created_at)
     from run r where r.fy = y.id and r.date = n.date and r.eff <> 0) as entries_that_day
from yr y left join first_neg n on n.fy = y.id
order by y.school, y.starts_on;
