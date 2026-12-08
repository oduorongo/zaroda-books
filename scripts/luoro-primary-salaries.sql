-- LUORO PRIMARY (organisation Peter Oduor Ongo), Operations: the watchman and the BOM teacher and cook, paid in cash from SSW,
-- the wi-fi subscription to Exton Technical Ltd, paid in cash from ICT,
-- and the other cash payments moved to the withdrawal that pays them.
-- Neon SQL Editor.
--
-- SALARIES runs as a preview: it reports what it would do and saves nothing. Change
-- `preview boolean := true` to false and run it again to save. Safe to run any number of times.
--
-- Each payee gets at most one voucher a month. The salaries come first; the wi-fi takes the cash they leave. In a month with a withdrawal from the bank it is
-- dated the last withdrawal, otherwise the month end, and it pays every month owed (oldest first)
-- that the cash box can take without going below zero on that day or any later day, across the
-- following years too. What it cannot take waits for the next month, into the next year if need
-- be. A month owed is never posted while the cash cannot cover it.
-- Any other cash payment (except KPLC) that the cash box cannot cover on its date, or that would
-- leave the box short on a later day, moves to the first later withdrawal that covers it. Those come
-- before the salaries. One that no withdrawal covers stays where it is and is named.
-- The years' books follow one another: each year's opening cash is set to the year before's closing.
-- Nothing is saved while a month on or after the earliest change is closed: it names them.

-- SALARIES
do $$
declare
  preview boolean := true;
  org uuid; owner uuid; new_id uuid; rr record; mm record; pp record;
  v_paid bigint := 0; v_av bigint; v_seg int := 0; v_day date; v_earliest date := 'infinity'; v_pass int; v_s0 date;
  n_new int := 0; n_upd int := 0; n_del int := 0; n_open int := 0;
  v_log text := ''; waiting text := ''; reopen text; summary text; n_oth int := 0; v_stuck text;
begin
  create temp table _book on commit drop as
    select a.id, s.org_id from accounts a join schools s on s.id = a.school_id join orgs o on o.id = s.org_id
    where s.name = 'LUORO PRIMARY' and o.name = 'Peter Oduor Ongo' and a.type = 'OPERATIONS' and a.archived_at is null;
  select org_id into org from _book limit 1;
  if org is null then raise exception 'No LUORO PRIMARY Operations book found in Peter Oduor Ongo.'; end if;
  select user_id into owner from memberships where org_id = org order by (role = 'owner') desc, created_at limit 1;

  create temp table _series (payee text, ord int, pre text, post text, amount bigint, first date, last date, head text, pass int) on commit drop;
  insert into _series values
    ('JOHN OTIENO', 1, 'Being payment for watchman salary for ', '', 500000, '2023-02-01', '2026-06-01', 'SSW', 1),
    ('BOM TEACHER AND COOK', 2, 'Being payment for salaries for ',
     ': BOM teacher Richard Odira 7,000; cook Naomi Atieno 5,000', 1200000, '2023-02-01', '2026-06-01', 'SSW', 1),
    ('EXTON TECHNICAL LTD', 3, 'Being payment for wi-fi subscription for ', '', 450000, '2023-02-01', '2026-06-01', 'ICT', 2);

  -- the years, in order; a year follows the one before when that is the year just before it
  create temp table _fy on commit drop as
    select f.id, f.account_id, f.starts_on, f.ends_on, f.opening_cash,
      lag(f.id) over (order by f.starts_on) as prev_id,
      lag(f.ends_on) over (order by f.starts_on) as prev_end, 0 as seg
    from financial_years f where f.account_id in (select id from _book);
  select string_agg(distinct to_char(starts_on, 'YYYY') || '/' || to_char(ends_on, 'YY'), ', ') into reopen
    from _fy f where (select count(*) from _fy g where g.starts_on = f.starts_on) > 1;
  if reopen is not null then
    raise exception 'Nothing was saved. More than one LUORO PRIMARY Operations book is open for: %. Archive the extra ones first.', reopen;
  end if;
  reopen := null;
  for rr in select * from _fy order by starts_on loop
    if rr.prev_end is null or rr.prev_end + 1 <> rr.starts_on then v_seg := v_seg + 1; end if;
    update _fy set seg = v_seg where id = rr.id;
  end loop;
  update _fy set prev_id = null where prev_end is null or prev_end + 1 <> starts_on;

  create temp table _per on commit drop as
    select p.id, p.month, p.status, p.financial_year_id as fy from periods p where p.financial_year_id in (select id from _fy);

  -- salary vouchers already posted, and the months each covers
  create temp table _old on commit drop as
    select t.id, t.date, t.cash, t.narration, t.period_id, upper(t.particulars) as payee,
      to_date(substring(t.narration from 'for ([A-Za-z]+ [0-9]{4})'), 'FMMonth YYYY') as first_month,
      to_date(coalesce(substring(t.narration from ' to ([A-Za-z]+ [0-9]{4})'), substring(t.narration from 'for ([A-Za-z]+ [0-9]{4})')), 'FMMonth YYYY') as last_month,
      (select a.vote_head_id from allocations a where a.transaction_id = t.id limit 1) as head_id,
      false as keep
    from transactions t join _per per on per.id = t.period_id
    where t.kind = 'payment' and upper(t.particulars) in (select payee from _series)
      and substring(t.narration from 'for ([A-Za-z]+ [0-9]{4})') is not null;

  -- other cash payments that may move to a withdrawal; KPLC stays where it is
  create temp table _oth on commit drop as
    select t.id, t.date, t.cash, t.particulars, t.created_at, per.fy, null::date as new_date
    from transactions t join _per per on per.id = t.period_id
    where t.kind = 'payment' and t.cash > 0 and t.bank = 0 and t.particulars not ilike '%kplc%'
      and t.id not in (select id from _old);

  -- the months owed, in every year whose book is open
  create temp table _owed on commit drop as
    select s.payee, s.ord, s.amount, g::date as month, null::date as paid_on
    from _series s cross join lateral generate_series(s.first, s.last, interval '1 month') g
    where exists (select 1 from _per where month = g::date);
  select string_agg(distinct to_char(g, 'FMMonth YYYY'), ', ') into reopen
    from _series s cross join lateral generate_series(s.first, s.last, interval '1 month') g
    where not exists (select 1 from _per where month = g::date);
  if reopen is not null then raise exception 'Nothing was saved. LUORO PRIMARY has no financial year for: %. Open the year in the app first.', reopen; end if;

  -- cash in hand day by day without what may move, and the least it falls to from each day on
  create temp table _days on commit drop as
    with fixed as (
      select per.fy, t.date,
        case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
          else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end as eff,
        (t.kind = 'contra' and t.contra_from = 'bank' and t.contra_to = 'cash') as withdrawal
      from transactions t join _per per on per.id = t.period_id
      where t.id not in (select id from _old) and t.id not in (select id from _oth)
    ),
    days as (
      select fy, date, bool_or(w) as withdrawal from (
        select fy, date, withdrawal as w from fixed
        union all select fy, (month + interval '1 month' - interval '1 day')::date, false from _per
        union all select fy, date, false from _oth
      ) z group by fy, date
    ),
    bal as (
      select d.fy, d.date, d.withdrawal, f.seg,
        (select f0.opening_cash from _fy f0 where f0.seg = f.seg order by f0.starts_on limit 1)
        + coalesce((select sum(x.eff) from fixed x join _fy fx on fx.id = x.fy where fx.seg = f.seg and x.date <= d.date), 0) as bal
      from days d join _fy f on f.id = d.fy
    )
    select fy, date, withdrawal, seg, bal, min(bal) over (partition by seg order by date desc) as low from bal;

  -- month by month: other payments first, then one voucher per payee, on the last withdrawal or else the month end.
  -- The salaries are placed over all the months first; the wi-fi then takes what cash they leave.
  for v_pass in 1..2 loop
  v_seg := 0;
  for mm in select per.month, f.seg from _per per join _fy f on f.id = per.fy order by per.month loop
    if mm.seg <> v_seg then v_paid := 0; v_seg := mm.seg; end if;
    for rr in select * from _days where v_pass = 1 and date >= mm.month and date < mm.month + interval '1 month' order by date loop
      for pp in select * from _oth where new_date is null and date <= rr.date order by date, created_at loop
        if (pp.date = rr.date or rr.withdrawal) and pp.cash <= rr.low - v_paid
          and (rr.fy = pp.fy or not exists (select 1 from allocations a join vote_heads v on v.id = a.vote_head_id
            where a.transaction_id = pp.id and not exists (select 1 from vote_heads v2 join _fy f2 on f2.account_id = v2.account_id
              where f2.id = rr.fy and v2.code = v.code))) then
          update _oth set new_date = rr.date where id = pp.id;
          v_paid := v_paid + pp.cash;
        end if;
      end loop;
    end loop;
    select coalesce(max(date) filter (where withdrawal), (mm.month + interval '1 month' - interval '1 day')::date) into v_day
      from _days where date >= mm.month and date < mm.month + interval '1 month';
    select min(date) into v_s0 from _days where seg = mm.seg;
    select min(d.bal - coalesce((select sum(o.amount) from _owed o where o.paid_on between v_s0 and d.date), 0)
        - coalesce((select sum(x.cash) from _oth x where x.new_date between v_s0 and d.date), 0))
      into v_av from _days d where d.seg = mm.seg and d.date >= v_day;
    for rr in select payee, amount from _series where pass = v_pass order by ord loop
      for pp in select month from _owed where payee = rr.payee and paid_on is null and month <= mm.month order by month loop
        exit when v_av < rr.amount;
        update _owed set paid_on = v_day where payee = rr.payee and month = pp.month;
        v_av := v_av - rr.amount; v_paid := v_paid + rr.amount;
      end loop;
    end loop;
  end loop;
  end loop;

  create temp table _want on commit drop as
    select o.payee, o.paid_on as date, min(o.month) as first_month, max(o.month) as last_month, count(*) as n,
      sum(o.amount) as cash,
      s.pre || to_char(min(o.month), 'FMMonth YYYY')
        || case when count(*) > 1 then ' to ' || to_char(max(o.month), 'FMMonth YYYY') || ' (' || count(*) || ' months)' else '' end
        || s.post || case when count(*) > 1 and s.post <> '' then ' a month' else '' end as narration,
      per.id as period_id, v.id as head_id, v.code as head_code, null::uuid as old_id
    from _owed o join _series s on s.payee = o.payee
    join _per per on per.month = date_trunc('month', o.paid_on)::date join _fy f on f.id = per.fy
    left join vote_heads v on v.account_id = f.account_id and upper(v.code) = s.head
    where o.paid_on is not null
    group by o.payee, o.paid_on, s.pre, s.post, per.id, v.id, v.code;

  select string_agg(distinct s.head || ' in ' || fy.label, ', ') into reopen
    from _owed o join _series s on s.payee = o.payee join _per per on per.month = o.month join _fy y on y.id = per.fy
    join financial_years fy on fy.id = y.id
    where not exists (select 1 from vote_heads v where v.account_id = y.account_id and upper(v.code) = s.head);
  if reopen is not null then raise exception 'Nothing was saved. Add these vote heads in the app first: %', reopen; end if;
  reopen := null;

  update _want w set old_id = (select o.id from _old o where o.payee = w.payee and o.first_month = w.first_month
    and o.last_month = w.last_month order by o.date limit 1);
  update _old set keep = true where id in (select old_id from _want);

  -- write: what changed, what is new, what is no longer owed
  for rr in select w.*, o.date as old_date, o.period_id as old_period from _want w join _old o on o.id = w.old_id
    where (o.date, o.cash, o.narration, o.period_id, o.head_id) is distinct from (w.date, w.cash, w.narration, w.period_id, w.head_id) loop
    v_earliest := least(v_earliest, rr.old_date, rr.date);
    update transactions set date = rr.date, period_id = rr.period_id, cash = rr.cash, narration = rr.narration where id = rr.old_id;
    update allocations set amount = rr.cash, vote_head_id = rr.head_id where transaction_id = rr.old_id;
    insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
      select org, owner, 'update', 'transaction', rr.old_id,
        json_build_object('date', o.date, 'cash', o.cash, 'narration', o.narration)::text,
        json_build_object('date', rr.date, 'cash', rr.cash, 'narration', rr.narration)::text
      from _old o where o.id = rr.old_id;
    v_log := v_log || E'\n  changed ' || to_char(rr.date, 'DD Mon YYYY') || '  ' || rr.payee || '  ' || to_char(rr.first_month, 'Mon YYYY')
      || case when rr.n > 1 then '-' || to_char(rr.last_month, 'Mon YYYY') else '' end || '  ' || to_char(rr.cash / 100, 'FM999,999,999');
    n_upd := n_upd + 1;
  end loop;

  for rr in select * from _want where old_id is null order by date, payee desc loop
    v_earliest := least(v_earliest, rr.date);
    new_id := gen_random_uuid();
    insert into transactions (id, period_id, date, kind, particulars, narration, cash, bank, created_by, created_at)
      values (new_id, rr.period_id, rr.date, 'payment', rr.payee, rr.narration, rr.cash, 0, owner, clock_timestamp());
    insert into allocations (transaction_id, vote_head_id, amount) values (new_id, rr.head_id, rr.cash);
    insert into audit_log (org_id, user_id, action, entity, entity_id, after) values (org, owner, 'create', 'transaction', new_id,
      json_build_object('id', new_id, 'date', rr.date, 'kind', 'payment', 'particulars', rr.payee, 'narration', rr.narration,
        'cash', rr.cash, 'bank', 0, 'allocations', json_build_array(json_build_object('voteHeadCode', rr.head_code, 'amount', rr.cash)))::text);
    v_log := v_log || E'\n  new     ' || to_char(rr.date, 'DD Mon YYYY') || '  ' || rr.payee || '  ' || to_char(rr.first_month, 'Mon YYYY')
      || case when rr.n > 1 then '-' || to_char(rr.last_month, 'Mon YYYY') else '' end || '  ' || to_char(rr.cash / 100, 'FM999,999,999');
    n_new := n_new + 1;
  end loop;

  for rr in select * from _old where not keep order by date loop
    v_earliest := least(v_earliest, rr.date);
    insert into audit_log (org_id, user_id, action, entity, entity_id, before)
      select org, owner, 'delete', 'transaction', t.id, row_to_json(t)::text from transactions t where t.id = rr.id;
    delete from transactions where id = rr.id;
    v_log := v_log || E'\n  removed ' || to_char(rr.date, 'DD Mon YYYY') || '  ' || rr.payee || '  ' || to_char(rr.first_month, 'Mon YYYY')
      || case when rr.last_month <> rr.first_month then '-' || to_char(rr.last_month, 'Mon YYYY') else '' end;
    n_del := n_del + 1;
  end loop;

  -- each year opens with the year before's closing cash
  for rr in select o.*, per.id as period_id, per.fy as to_fy from _oth o
      join _per per on per.month = date_trunc('month', o.new_date)::date
      where o.new_date is not null and o.new_date <> o.date order by o.date loop
    v_earliest := least(v_earliest, rr.date, rr.new_date);
    if rr.to_fy <> rr.fy then
      update allocations a set vote_head_id = v2.id from vote_heads v, vote_heads v2, _fy f2
        where a.transaction_id = rr.id and v.id = a.vote_head_id and f2.id = rr.to_fy
          and v2.account_id = f2.account_id and v2.code = v.code;
    end if;
    update transactions set date = rr.new_date, period_id = rr.period_id where id = rr.id;
    insert into audit_log (org_id, user_id, action, entity, entity_id, before, after) values (org, owner, 'update', 'transaction', rr.id,
      json_build_object('date', rr.date)::text, json_build_object('date', rr.new_date)::text);
    v_log := v_log || E'\n  moved   ' || to_char(rr.date, 'DD Mon YYYY') || ' -> ' || to_char(rr.new_date, 'DD Mon YYYY') || '  '
      || rr.particulars || '  ' || to_char(rr.cash / 100, 'FM999,999,999');
    n_oth := n_oth + 1;
  end loop;
  select string_agg(to_char(date, 'DD Mon YYYY') || '  ' || particulars || '  ' || to_char(cash / 100, 'FM999,999,999'), E'\n  ' order by date)
    into v_stuck from _oth where new_date is null;

  for rr in select * from _fy where prev_id is not null order by starts_on loop
    select f.opening_cash + coalesce(sum(case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
        else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end), 0)
      into v_av
      from financial_years f left join periods p on p.financial_year_id = f.id left join transactions t on t.period_id = p.id
      where f.id = rr.prev_id group by f.opening_cash;
    if v_av <> (select opening_cash from financial_years where id = rr.id) then
      v_earliest := least(v_earliest, rr.starts_on);
      insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
        select org, owner, 'update', 'financial_year', rr.id, json_build_object('openingCash', opening_cash)::text,
          json_build_object('openingCash', v_av)::text from financial_years where id = rr.id;
      update financial_years set opening_cash = v_av where id = rr.id;
      n_open := n_open + 1;
    end if;
  end loop;

  select string_agg(to_char(month, 'FMMonth YYYY'), ', ' order by month) into reopen
    from _per where status = 'closed' and month >= date_trunc('month', v_earliest);
  if reopen is not null then
    raise exception 'Nothing was saved. Reopen these months in the app, then run this again: %', reopen;
  end if;

  with seq as (
    select t.id, p.financial_year_id as fy, t.vr_no as old_no,
      (row_number() over (partition by p.financial_year_id order by t.date, t.created_at, t.id))::text as new_no
    from transactions t join periods p on p.id = t.period_id
    where p.financial_year_id in (select id from _fy) and t.kind = 'payment'
  ),
  m as (select * from seq where old_no is distinct from new_no),
  u as (update transactions t set vr_no = m.new_no from m where t.id = m.id returning t.id)
  insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
  select org, owner, 'voucher.resequenced', 'financial_year', fy,
    json_agg(json_build_object('id', id, 'vrNo', old_no) order by new_no::int)::text,
    json_agg(json_build_object('id', id, 'vrNo', new_no) order by new_no::int)::text
  from m group by fy;

  select string_agg(payee || ': ' || months || ' (' || to_char(total / 100, 'FM999,999,999') || ')', E'\n  ') into waiting from (
    select payee, string_agg(to_char(month, 'FMMonth YYYY'), ', ' order by month) as months, sum(amount) as total
    from _owed where paid_on is null group by payee
  ) w;

  summary := format('%s new, %s changed, %s removed vouchers (salaries and wi-fi); %s other payment(s) moved; %s opening balance(s) set.',
      n_new, n_upd, n_del, n_oth, n_open)
    || v_log
    || case when v_stuck is not null then E'\nNo later withdrawal covers these, so they stay on their dates:\n  ' || v_stuck else '' end
    || case when waiting is not null then E'\nNot yet paid, waiting for cash from the bank:\n  ' || waiting else '' end;
  if preview then raise exception E'PREVIEW, nothing was saved.\n%', summary; end if;
  raise notice '%', summary;
end $$;

-- CHECK (read only). Every month that ends with cash in hand below zero, with what was withdrawn and
-- paid in cash that month. Nothing listed means every month is regular.
with book as (
  select a.id from accounts a join schools s on s.id = a.school_id join orgs o on o.id = s.org_id
  where s.name = 'LUORO PRIMARY' and o.name = 'Peter Oduor Ongo' and a.type = 'OPERATIONS' and a.archived_at is null
),
per as (
  select p.id, p.month, p.status, f.id as fy, f.label, f.opening_cash from periods p
  join financial_years f on f.id = p.financial_year_id where f.account_id in (select id from book)
),
tx as (
  select per.fy, per.month, t.date, t.kind, t.particulars, t.cash, t.contra_from, t.contra_to,
    case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
      else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end as eff
  from transactions t join per on per.id = t.period_id
),
m as (
  select per.label, per.month, per.status, per.fy, per.opening_cash
    + coalesce((select sum(eff) from tx where tx.fy = per.fy and tx.month <= per.month), 0) as month_end
  from per
)
select m.label as year, to_char(m.month, 'FMMonth YYYY') as month, m.status,
  round(m.month_end / 100.0, 2) as cash_at_month_end,
  round(coalesce((select sum(cash) from tx where tx.fy = m.fy and tx.month = m.month and kind = 'contra' and contra_to = 'cash'), 0) / 100.0, 2) as withdrawn,
  round(coalesce((select sum(cash) from tx where tx.fy = m.fy and tx.month = m.month and kind = 'payment'
    and upper(particulars) not in ('JOHN OTIENO', 'BOM TEACHER AND COOK', 'EXTON TECHNICAL LTD')), 0) / 100.0, 2) as other_cash_paid,
  (select string_agg(to_char(date, 'DD Mon') || ' ' || particulars || ' ' || to_char(cash / 100, 'FM999,999'), '; ' order by date)
     from tx where tx.fy = m.fy and tx.month = m.month and kind = 'payment' and cash > 0
       and upper(particulars) not in ('JOHN OTIENO', 'BOM TEACHER AND COOK', 'EXTON TECHNICAL LTD')) as other_payments
from m where m.month_end < 0
order by m.month;
