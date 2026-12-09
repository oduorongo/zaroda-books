-- Read only. Luoro Tuition books (Peter Oduor Ongo): each month's bank as the entries give it, next to the bank
-- statement balance entered in the app and the snapshot saved when the month closed. The first rows show the
-- year's opening bank against the year before's closing.
with fy as (
  select f.id, f.label, f.starts_on, f.opening_bank, s.name as school, s.id as school_id
  from financial_years f join accounts a on a.id = f.account_id join schools s on s.id = a.school_id join orgs o on o.id = s.org_id
  where s.name ilike '%luoro%' and o.name = 'Peter Oduor Ongo' and a.type = 'TUITION' and a.archived_at is null
),
tx as (
  select p.financial_year_id as fy, p.month,
    case t.kind when 'receipt' then t.bank when 'payment' then -t.bank
      else case when t.contra_to = 'bank' then t.bank else -t.bank end end as bank
  from transactions t join periods p on p.id = t.period_id where p.financial_year_id in (select id from fy)
),
closing as (select f.id, f.opening_bank + coalesce((select sum(bank) from tx where tx.fy = f.id), 0) as bank from fy f)
select f.school, f.label as year, 'Opening' as month, null as status,
  round(f.opening_bank / 100.0, 2) as book_bank,
  round((select c.bank from closing c join fy g on g.id = c.id where g.school_id = f.school_id and g.starts_on = f.starts_on - interval '1 year') / 100.0, 2) as statement_bank,
  null::numeric as saved_bank, 'statement_bank here = last year''s closing' as note, f.starts_on as sort
from fy f
union all
select f.school, f.label, to_char(p.month, 'Mon YYYY'), p.status,
  round((f.opening_bank + coalesce((select sum(bank) from tx where tx.fy = f.id and tx.month <= p.month), 0)) / 100.0, 2),
  round(p.statement_bank / 100.0, 2), round(p.closing_bank / 100.0, 2),
  (select count(*) from tx where tx.fy = f.id and tx.month = p.month)::text || ' entries', p.month
from fy f join periods p on p.financial_year_id = f.id
order by school, sort, month desc;
