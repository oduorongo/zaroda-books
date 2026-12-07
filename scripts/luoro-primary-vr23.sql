-- LUORO PRIMARY (Peter Oduor Ongo), Operations 2025/26: voucher 23, bank charges on 30 June 2026,
-- from KSh 637.10 to KSh 408.80 so the bank does not end the year below zero. Changes nothing unless it
-- finds exactly that voucher, in an open month, charged to one vote head.
do $$
declare
  t record; n int; actor uuid; aft text;
begin
  select tr.*, s.org_id, per.status into t
  from transactions tr join periods per on per.id = tr.period_id join financial_years f on f.id = per.financial_year_id
  join accounts a on a.id = f.account_id join schools s on s.id = a.school_id join orgs o on o.id = s.org_id
  where s.name = 'LUORO PRIMARY' and o.name = 'Peter Oduor Ongo' and a.type = 'OPERATIONS' and a.archived_at is null
    and f.label = '2025/26' and tr.kind = 'payment' and tr.vr_no = '23';
  if t.id is null then raise exception 'Voucher 23 not found in LUORO PRIMARY 2025/26.'; end if;
  if t.bank <> 63710 or t.cash <> 0 then raise exception 'Voucher 23 is not the KSh 637.10 bank payment (cash %, bank %). Nothing changed.', to_char(t.cash / 100.0, 'FM999,999,990.00'), to_char(t.bank / 100.0, 'FM999,999,990.00'); end if;
  if t.status = 'closed' then raise exception 'June 2026 is closed. Reopen it in the app, then run this again.'; end if;
  select count(*) into n from allocations where transaction_id = t.id;
  if n <> 1 then raise exception 'Voucher 23 is split over % vote heads. Change it in the app instead.', n; end if;
  select m.user_id into actor from memberships m where m.org_id = t.org_id order by (m.role = 'owner') desc limit 1;

  update transactions set bank = 40880 where id = t.id;
  update allocations set amount = 40880 where transaction_id = t.id;
  select row_to_json(x)::text into aft from transactions x where x.id = t.id;
  insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
    values (t.org_id, actor, 'update', 'transaction', t.id, json_build_object('bank', t.bank)::text, aft);
  raise notice 'Voucher 23 (%, %) is now KSh 408.80 from bank.', t.particulars, t.date;
end $$;
