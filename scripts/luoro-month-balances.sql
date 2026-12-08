-- Read only. LUORO PRIMARY and LUORO JUNIOR SCHOOL (Peter Oduor Ongo), Operations: cash and bank at the end of
-- every month as the entries give them, next to what the app saved when the month was closed.
with fy as (
  select f.id, f.label, f.opening_cash, f.opening_bank, s.name as school
  from financial_years f join accounts a on a.id = f.account_id join schools s on s.id = a.school_id join orgs o on o.id = s.org_id
  where s.name in ('LUORO JUNIOR SCHOOL', 'LUORO PRIMARY') and o.name = 'Peter Oduor Ongo' and a.type = 'OPERATIONS' and a.archived_at is null
),
tx as (
  select p.financial_year_id as fy, p.month,
    case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
      else case when t.contra_to = 'cash' then t.cash else -t.cash end end as cash,
    case t.kind when 'receipt' then t.bank when 'payment' then -t.bank
      else case when t.contra_to = 'bank' then t.bank else -t.bank end end as bank
  from transactions t join periods p on p.id = t.period_id where p.financial_year_id in (select id from fy)
)
select f.school, f.label as year, to_char(p.month, 'Mon YYYY') as month, p.status,
  round((f.opening_cash + coalesce((select sum(cash) from tx where tx.fy = f.id and tx.month <= p.month), 0)) / 100.0, 2) as cash_end,
  round((f.opening_bank + coalesce((select sum(bank) from tx where tx.fy = f.id and tx.month <= p.month), 0)) / 100.0, 2) as bank_end,
  round(p.closing_cash / 100.0, 2) as saved_cash, round(p.closing_bank / 100.0, 2) as saved_bank
from fy f join periods p on p.financial_year_id = f.id
order by f.school desc, p.month;
