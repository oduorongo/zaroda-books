-- Undoes what the salary scripts did outside LUORO JUNIOR SCHOOL (Peter Oduor Ongo), and resets that
-- school's salary vouchers and moved payments so luoro-salaries.sql can place them again.
-- Neon SQL Editor. Runs as a preview; change `preview boolean := true` to false to save.
--   1. removes every watchman and BOM salary voucher from the Luoro Operations books: LUORO JS
--      (Joyce Maseno), LUORO PRIMARY and LUORO JUNIOR SCHOOL
--   2. puts every other payment the block moved back on its original date
--   3. sets each year's opening cash in LUORO JS to the year before's closing, as the app does
--   4. renumbers the vouchers
-- Nothing is saved while a month it needs to change is closed.

-- REPAIR
do $$
declare
  preview boolean := true;
  actor uuid; rr record; tgt uuid; v_cash bigint; reopen text;
  n_del int := 0; n_back int := 0; n_open int := 0; v_log text := '';
begin
  select m.user_id into actor from memberships m join orgs o on o.id = m.org_id
    where o.name = 'Peter Oduor Ongo' and m.role = 'owner' limit 1;
  if actor is null then raise exception 'Organisation Peter Oduor Ongo not found.'; end if;

  create temp table _fy on commit drop as
    select f.id, f.label, f.starts_on, f.opening_cash, a.id as account_id, s.id as school_id, s.name as school, s.org_id, o.name as org
    from financial_years f join accounts a on a.id = f.account_id join schools s on s.id = a.school_id join orgs o on o.id = s.org_id
    where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null;
  create temp table _per on commit drop as
    select p.id, p.month, p.status, p.financial_year_id as fy from periods p where p.financial_year_id in (select id from _fy);
  create temp table _touched (school_id uuid, month date) on commit drop;

  -- 1. salary vouchers
  for rr in select t.id, t.date, t.cash, t.particulars, per.status, f.school, f.school_id, f.label, f.org_id
    from transactions t join _per per on per.id = t.period_id join _fy f on f.id = per.fy
    where t.kind = 'payment' and upper(t.particulars) in ('JOSHUA OBIERO', 'BOM TEACHERS AND COOK') order by f.school, t.date loop
    insert into _touched values (rr.school_id, date_trunc('month', rr.date));
    insert into audit_log (org_id, user_id, action, entity, entity_id, before)
      select rr.org_id, actor, 'delete', 'transaction', t.id, row_to_json(t)::text from transactions t where t.id = rr.id;
    delete from transactions where id = rr.id;
    n_del := n_del + 1;
  end loop;

  -- 2. other payments back on their original dates
  for rr in select t.id, t.date, t.particulars, t.cash, per.fy, f.account_id, f.org_id, f.school_id,
      (select (l.before::json ->> 'date')::date from audit_log l where l.entity_id = t.id and l.action = 'update'
         and l.before::json ->> 'date' is not null and l.before::json ->> 'cash' is null order by l.at limit 1) as original
    from transactions t join _per per on per.id = t.period_id join _fy f on f.id = per.fy
    where t.kind = 'payment' and exists (select 1 from audit_log l where l.entity_id = t.id and l.action = 'update'
      and l.before::json ->> 'date' is not null and l.before::json ->> 'cash' is null) loop
    continue when rr.original = rr.date;
    tgt := null;
    select per.id into tgt from _per per join _fy f on f.id = per.fy
      where f.account_id = rr.account_id and per.month = date_trunc('month', rr.original);
    if tgt is null then
      select per.id into tgt from _per per join _fy f on f.id = per.fy join _fy g on g.id = rr.fy
        where f.school_id = g.school_id and per.month = date_trunc('month', rr.original);
      if tgt is null then raise exception 'No open book holds % for %.', rr.original, rr.particulars; end if;
      update allocations a set vote_head_id = v2.id from vote_heads v, vote_heads v2, _per per, _fy f
        where a.transaction_id = rr.id and v.id = a.vote_head_id and per.id = tgt and f.id = per.fy
          and v2.account_id = f.account_id and v2.code = v.code;
    end if;
    insert into _touched values (rr.school_id, date_trunc('month', rr.date)), (rr.school_id, date_trunc('month', rr.original));
    update transactions set date = rr.original, period_id = tgt where id = rr.id;
    insert into audit_log (org_id, user_id, action, entity, entity_id, before, after) values (rr.org_id, actor, 'update', 'transaction', rr.id,
      json_build_object('date', rr.date)::text, json_build_object('date', rr.original)::text);
    v_log := v_log || E'\n  back to ' || to_char(rr.original, 'DD Mon YYYY') || '  ' || rr.particulars || '  ' || to_char(rr.cash / 100, 'FM999,999,999');
    n_back := n_back + 1;
  end loop;

  -- 3. LUORO JS opening cash follows its year before
  for rr in select f.*, (select g.id from _fy g where g.school_id = f.school_id and g.starts_on = f.starts_on - interval '1 year') as prev_id
    from _fy f where f.org = 'LUORO JS' order by f.starts_on loop
    continue when rr.prev_id is null;
    select g.opening_cash + coalesce(sum(case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
        else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end), 0)
      into v_cash
      from financial_years g left join periods p on p.financial_year_id = g.id left join transactions t on t.period_id = p.id
      where g.id = rr.prev_id group by g.opening_cash;
    if v_cash <> (select opening_cash from financial_years where id = rr.id) then
      insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
        select rr.org_id, actor, 'update', 'financial_year', rr.id, json_build_object('openingCash', opening_cash)::text,
          json_build_object('openingCash', v_cash)::text from financial_years where id = rr.id;
      update financial_years set opening_cash = v_cash where id = rr.id;
      insert into _touched values (rr.school_id, rr.starts_on);
      v_log := v_log || E'\n  ' || rr.school || ' ' || rr.label || ' opening cash set to ' || to_char(v_cash / 100, 'FM999,999,999');
      n_open := n_open + 1;
    end if;
  end loop;

  select string_agg(distinct f.school || ' ' || to_char(per.month, 'FMMonth YYYY'), ', ') into reopen
    from _per per join _fy f on f.id = per.fy
    where per.status = 'closed' and per.month >= (select min(x.month) from _touched x where x.school_id = f.school_id);
  if reopen is not null then
    raise exception 'Nothing was saved. Reopen these months in the app, then run this again: %', reopen;
  end if;

  -- 4. voucher numbers
  with seq as (
    select t.id, f.org_id, p.financial_year_id as fy, t.vr_no as old_no,
      (row_number() over (partition by p.financial_year_id order by t.date, t.created_at, t.id))::text as new_no
    from transactions t join periods p on p.id = t.period_id join _fy f on f.id = p.financial_year_id
    where t.kind = 'payment'
  ),
  m as (select * from seq where old_no is distinct from new_no),
  u as (update transactions t set vr_no = m.new_no from m where t.id = m.id returning t.id)
  insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
  select org_id, actor, 'voucher.resequenced', 'financial_year', fy,
    json_agg(json_build_object('id', id, 'vrNo', old_no) order by new_no::int)::text,
    json_agg(json_build_object('id', id, 'vrNo', new_no) order by new_no::int)::text
  from m group by org_id, fy;

  if preview then
    raise exception E'PREVIEW, nothing was saved.\n% salary vouchers removed, % payments put back, % opening balance(s) set.%',
      n_del, n_back, n_open, v_log;
  end if;
  raise notice '% salary vouchers removed, % payments put back, % opening balance(s) set.%', n_del, n_back, n_open, v_log;
end $$;

-- CHECK (read only). Every Luoro Operations book: who it belongs to, its opening cash, how many
-- entries it holds and how many of them are salary vouchers.
select o.name as organisation, s.name as school, f.label as year, left(a.id::text, 8) as book_ref,
  round(f.opening_cash / 100.0) as opening_cash, count(t.id) as entries,
  count(t.id) filter (where upper(t.particulars) in ('JOSHUA OBIERO', 'BOM TEACHERS AND COOK')) as salary_vouchers
from accounts a
join schools s on s.id = a.school_id
join orgs o on o.id = s.org_id
join financial_years f on f.account_id = a.id
left join periods p on p.financial_year_id = f.id
left join transactions t on t.period_id = p.id
where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
group by o.name, s.name, f.label, a.id, f.opening_cash
order by f.label, o.name, s.name;
