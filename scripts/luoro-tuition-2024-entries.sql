-- Read only. LUORO JUNIOR SCHOOL Tuition 2024/25: every entry that touches the bank, with the bank balance after it.
with f as (
  select f.id, f.opening_bank from financial_years f join accounts a on a.id = f.account_id join schools s on s.id = a.school_id
  join orgs o on o.id = s.org_id
  where s.name = 'LUORO JUNIOR SCHOOL' and o.name = 'Peter Oduor Ongo' and a.type = 'TUITION' and a.archived_at is null and f.label = '2024/25'
),
tx as (
  select t.date, t.created_at, t.id, t.kind, coalesce(t.receipt_no, t.vr_no) as no, t.particulars, t.narration,
    case t.kind when 'receipt' then t.bank when 'payment' then -t.bank
      else case when t.contra_to = 'bank' then t.bank else -t.bank end end as eff
  from transactions t join periods p on p.id = t.period_id where p.financial_year_id = (select id from f)
)
select to_char(date, 'DD Mon YYYY') as date, kind, no, particulars, round(eff / 100.0, 2) as bank_in_out,
  round(((select opening_bank from f) + sum(eff) over (order by date, created_at, id)) / 100.0, 2) as bank_after, narration
from tx where eff <> 0 order by tx.date, tx.created_at, tx.id;
