-- Luoro JS, Operations: the watchman and the BOM teachers and cook, paid in cash from PER.
-- Neon SQL Editor.
--
-- SALARIES runs as a preview: it reports what it would do and saves nothing. Change
-- `preview boolean := true` to false and run it again to save. Safe to run any number of times:
--   1. posts every month not yet paid, in each year whose book is open, dated the month end
--   2. amends a voucher whose amount or narration is not what is set below
--   3. a payment the cash box cannot cover on its month end, or that would leave the box short
--      on any later day of the year, moves to the first withdrawal from the bank that covers it
--   4. renumbers the vouchers 1..N per year in date order
-- Nothing is saved while a month it needs to change is closed: it names the months to reopen.

-- SALARIES
do $$
declare
  preview boolean := true;
  org uuid; owner uuid; hid uuid; hcode text; tgt record; rr record; dd record; pp record;
  paid bigint; n_post int := 0; n_amend int := 0; n_move int := 0;
  reopen text := ''; moved text := ''; unpaid text := ''; summary text;
begin
  create temp table _book on commit drop as
    select a.id, s.org_id from accounts a join schools s on s.id = a.school_id
    where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null;
  select org_id into org from _book limit 1;
  if org is null then raise exception 'No Luoro Operations book found.'; end if;
  select user_id into owner from memberships where org_id = org order by (role = 'owner') desc, created_at limit 1;

  create temp table _series (payee text, pre text, post text, amount bigint, first date, last date) on commit drop;
  insert into _series values
    ('JOSHUA OBIERO', 'Being payment for watchman salary for ', '', 500000, '2022-10-01', '2026-06-01'),
    ('BOM TEACHERS AND COOK', 'Being payment for salaries for ',
     ': BOM teachers Maurine Owino 9,000, Irene Auma 9,000, Collins Onyango 9,000, Sammy Erick 9,000, Collins Odoyo 9,000; cook Beatrice Odoyo 5,000',
     5000000, '2023-07-01', '2026-06-01');

  create temp table _per on commit drop as
    select p.id, p.month, p.status, p.financial_year_id as fy, f.account_id from periods p
    join financial_years f on f.id = p.financial_year_id where f.account_id in (select id from _book);

  create temp table _sal on commit drop as
    select t.id, t.date, t.cash, t.narration, t.created_at, upper(t.particulars) as payee, per.fy, per.status,
      to_date(substring(t.narration from 'for ([A-Za-z]+ [0-9]{4})'), 'FMMonth YYYY') as for_month,
      null::date as due, null::date as new_date
    from transactions t join _per per on per.id = t.period_id
    where t.kind = 'payment' and upper(t.particulars) in (select payee from _series)
      and substring(t.narration from 'for ([A-Za-z]+ [0-9]{4})') is not null;

  -- 1. months not yet paid
  for rr in
    select s.payee, s.pre, s.post, s.amount, g::date as month, per.id as period_id, per.status, per.fy, per.account_id
    from _series s cross join lateral generate_series(s.first, s.last, interval '1 month') g
    join _per per on per.month = g::date
    where not exists (select 1 from _sal x where x.payee = s.payee and x.for_month = g::date)
    order by g, s.payee desc
  loop
    if rr.status = 'closed' then reopen := reopen || to_char(rr.month, 'FMMonth YYYY') || ', '; continue; end if;
    hid := null;
    select id, code into hid, hcode from vote_heads where account_id = rr.account_id
      and (upper(code) = 'PER' or name ilike 'personal emolument%') order by (upper(code) = 'PER') desc limit 1;
    if hid is null then raise exception 'No PER vote head in the book for %.', to_char(rr.month, 'FMMonth YYYY'); end if;
    insert into _sal values (gen_random_uuid(), (rr.month + interval '1 month' - interval '1 day')::date, rr.amount,
      rr.pre || to_char(rr.month, 'FMMonth YYYY') || rr.post, clock_timestamp(), rr.payee, rr.fy, 'open', rr.month, null, null)
    returning * into pp;
    insert into transactions (id, period_id, date, kind, particulars, narration, cash, bank, created_by, created_at)
      values (pp.id, rr.period_id, pp.date, 'payment', rr.payee, pp.narration, rr.amount, 0, owner, pp.created_at);
    insert into allocations (transaction_id, vote_head_id, amount) values (pp.id, hid, rr.amount);
    insert into audit_log (org_id, user_id, action, entity, entity_id, after) values (org, owner, 'create', 'transaction', pp.id,
      json_build_object('id', pp.id, 'date', pp.date, 'kind', 'payment', 'particulars', rr.payee, 'narration', pp.narration,
        'cash', rr.amount, 'bank', 0, 'allocations', json_build_array(json_build_object('voteHeadCode', hcode, 'amount', rr.amount)))::text);
    n_post := n_post + 1;
  end loop;

  -- 2. amount and narration as set above
  for rr in
    select x.id, x.cash, x.narration, x.status, x.for_month, s.amount, s.pre || to_char(x.for_month, 'FMMonth YYYY') || s.post as want
    from _sal x join _series s on s.payee = x.payee
    where x.cash <> s.amount or x.narration <> s.pre || to_char(x.for_month, 'FMMonth YYYY') || s.post
  loop
    if rr.status = 'closed' then reopen := reopen || to_char(rr.for_month, 'FMMonth YYYY') || ', '; continue; end if;
    update transactions set cash = rr.amount, narration = rr.want where id = rr.id;
    update allocations set amount = rr.amount where transaction_id = rr.id;
    insert into audit_log (org_id, user_id, action, entity, entity_id, before, after) values (org, owner, 'update', 'transaction', rr.id,
      json_build_object('cash', rr.cash, 'narration', rr.narration)::text, json_build_object('cash', rr.amount, 'narration', rr.want)::text);
    update _sal set cash = rr.amount, narration = rr.want where id = rr.id;
    n_amend := n_amend + 1;
  end loop;

  -- 3. cash in hand without the salaries, and the least it falls to from each day to the year end
  update _sal set due = (for_month + interval '1 month' - interval '1 day')::date;
  create temp table _cal on commit drop as
    with fixed as (
      select per.fy, t.date,
        case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
          else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end as eff,
        (t.kind = 'contra' and t.contra_from = 'bank' and t.contra_to = 'cash') as withdrawal
      from transactions t join _per per on per.id = t.period_id
      where t.id not in (select id from _sal)
    ),
    days as (
      select fy, date, bool_or(w) as withdrawal from (
        select fy, date, withdrawal as w from fixed union all select fy, due, false from _sal
      ) z group by fy, date
    ),
    bal as (
      select d.fy, d.date, d.withdrawal,
        f.opening_cash + coalesce((select sum(eff) from fixed x where x.fy = d.fy and x.date <= d.date), 0) as bal
      from days d join financial_years f on f.id = d.fy
    )
    select fy, date, withdrawal, min(bal) over (partition by fy order by date desc) as least from bal;

  for rr in select distinct fy from _sal loop
    paid := 0;
    for dd in select * from _cal where fy = rr.fy order by date loop
      for pp in select * from _sal where fy = rr.fy and new_date is null and due <= dd.date order by due, payee desc loop
        if (dd.date = pp.due or dd.withdrawal) and pp.cash <= dd.least - paid then
          update _sal set new_date = dd.date where id = pp.id;
          paid := paid + pp.cash;
        end if;
      end loop;
    end loop;
  end loop;

  for pp in select * from _sal where new_date is null order by due loop
    unpaid := unpaid || E'\n  ' || pp.payee || ' for ' || to_char(pp.for_month, 'FMMonth YYYY');
  end loop;

  for pp in select * from _sal where coalesce(new_date, due) <> date order by due loop
    select id, status into tgt from _per where fy = pp.fy and month = date_trunc('month', coalesce(pp.new_date, pp.due))::date;
    if pp.status = 'closed' or tgt.status = 'closed' then
      if pp.status = 'closed' then reopen := reopen || to_char(pp.date, 'FMMonth YYYY') || ', '; end if;
      if tgt.status = 'closed' then reopen := reopen || to_char(coalesce(pp.new_date, pp.due), 'FMMonth YYYY') || ', '; end if;
      continue;
    end if;
    update transactions set date = coalesce(pp.new_date, pp.due), period_id = tgt.id where id = pp.id;
    insert into audit_log (org_id, user_id, action, entity, entity_id, before, after) values (org, owner, 'update', 'transaction', pp.id,
      json_build_object('date', pp.date)::text, json_build_object('date', coalesce(pp.new_date, pp.due))::text);
    moved := moved || E'\n  ' || pp.payee || ' for ' || to_char(pp.for_month, 'FMMonth YYYY') || ': '
      || to_char(pp.date, 'DD Mon YYYY') || ' -> ' || to_char(coalesce(pp.new_date, pp.due), 'DD Mon YYYY');
    n_move := n_move + 1;
  end loop;

  if reopen <> '' then
    raise exception 'Nothing was saved. Reopen these months in the app, then run this again: %',
      (select string_agg(distinct m, ', ') from unnest(string_to_array(rtrim(reopen, ', '), ', ')) m);
  end if;

  -- 4. voucher numbers. Payments posted together share one entry time, so on a shared date they
  -- would number in no particular order: a microsecond apart, in the order of the months they pay.
  with o as (
    select id, row_number() over (partition by created_at order by for_month, payee desc) - 1 as n from _sal
  )
  update transactions t set created_at = t.created_at + o.n * interval '1 microsecond' from o where t.id = o.id and o.n > 0;

  -- 4. voucher numbers
  with seq as (
    select t.id, p.financial_year_id as fy, t.vr_no as old_no,
      (row_number() over (partition by p.financial_year_id order by t.date, t.created_at, t.id))::text as new_no
    from transactions t join periods p on p.id = t.period_id
    join financial_years f on f.id = p.financial_year_id
    where f.account_id in (select id from _book) and t.kind = 'payment'
  ),
  m as (select * from seq where old_no is distinct from new_no),
  u as (update transactions t set vr_no = m.new_no from m where t.id = m.id returning t.id)
  insert into audit_log (org_id, user_id, action, entity, entity_id, before, after)
  select org, owner, 'voucher.resequenced', 'financial_year', fy,
    json_agg(json_build_object('id', id, 'vrNo', old_no) order by new_no::int)::text,
    json_agg(json_build_object('id', id, 'vrNo', new_no) order by new_no::int)::text
  from m group by fy;

  summary := format('%s posted, %s amended, %s carried forward.', n_post, n_amend, n_move)
    || case when moved <> '' then E'\nCarried forward:' || moved else '' end
    || case when unpaid <> '' then E'\nNo withdrawal later in the year covers these, so they stay on the month end:' || unpaid else '' end;
  if preview then raise exception E'PREVIEW, nothing was saved.\n%', summary; end if;
  raise notice '%', summary;
end $$;

-- CHECK (read only). Salary payments not on their month end, and any month that ends with
-- cash in hand below zero. Nothing listed means every salary was paid on time and no month is short.
with book as (
  select a.id from accounts a join schools s on s.id = a.school_id
  where s.name ilike '%luoro%' and a.type = 'OPERATIONS' and a.archived_at is null
),
per as (
  select p.id, p.month, p.financial_year_id as fy, f.opening_cash from periods p
  join financial_years f on f.id = p.financial_year_id where f.account_id in (select id from book)
),
moves as (
  select per.fy, t.date,
    case t.kind when 'receipt' then t.cash when 'payment' then -t.cash
      else (case when t.contra_to = 'cash' then t.cash else 0 end) - (case when t.contra_from = 'cash' then t.cash else 0 end) end as eff
  from transactions t join per on per.id = t.period_id
),
lines as (
  select per.fy, (per.month + interval '1 month' - interval '1 day')::date as date, 'Month end' as what, null as vr_no
  from per
  union all
  select per.fy, t.date, initcap(t.particulars) || ' for ' || substring(t.narration from 'for ([A-Za-z]+ [0-9]{4})'), t.vr_no
  from transactions t join per on per.id = t.period_id
  where t.kind = 'payment' and upper(t.particulars) in ('JOSHUA OBIERO', 'BOM TEACHERS AND COOK')
    and t.date <> (to_date(substring(t.narration from 'for ([A-Za-z]+ [0-9]{4})'), 'FMMonth YYYY') + interval '1 month' - interval '1 day')::date
)
select r.date, r.what, r.vr_no,
  round(((select opening_cash from per where per.fy = r.fy limit 1)
    + coalesce((select sum(eff) from moves m where m.fy = r.fy and m.date <= r.date), 0)) / 100.0, 2) as cash_in_hand
from lines r
where r.what <> 'Month end'
   or (select opening_cash from per where per.fy = r.fy limit 1)
      + coalesce((select sum(eff) from moves m where m.fy = r.fy and m.date <= r.date), 0) < 0
order by r.date, r.what;
