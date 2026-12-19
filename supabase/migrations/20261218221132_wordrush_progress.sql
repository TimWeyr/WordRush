-- A small planet summary for the sky, round summaries for one planet, or
-- the catalog with sparse end-of-day states for the full-screen time slider.
create index if not exists game_events_player_world_round_idx
  on public.game_events (user_id, universe_id, round_uuid, item_uuid, "timestamp" desc)
  where user_id is not null;

create or replace function public.wordrush_progress(
  p_universe text, p_theme text default null, p_timeline boolean default false
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
with catalog as materialized (
  select t.id planet, c.id moon, r.uuid rid, r.id slug, coalesce(nullif(r.level,0),1) lvl,
         coalesce(r.free_tier,false) free, coalesce(nullif(b.word,''),r.id) label
  from public.universes u
  join public.themes t on t.universe_uuid=u.uuid
  join public.chapters c on c.themes_uuid=t.uuid
  join public.rounds r on r.chapter_uuid=c.uuid
  join public.items b on b.round_uuid=r.uuid and b.object_type='base'
  where u.id=p_universe and (p_theme is null or t.id=p_theme)
    and r.published is not false and coalesce(r.game,'sw') in ('w','sw')
    and (select auth.uid()) is not null
), answers as materialized (
  select a.*, count(*) over (partition by rid,role,word) copies
  from (
    select c.rid,i.uuid iid,i.object_type role,lower(btrim(coalesce(i.word,''))) word
    from catalog c join public.items i on i.round_uuid=c.rid
    where i.object_type in ('correct','distractor') and
      (nullif(i.word,'') is not null or nullif(i.image,'') is not null)
  ) a
), attempts as (
  -- Editors may re-create UUIDs. Only fall back to an unambiguous word
  -- with the same role in the same round. Chapter strings can be mixed.
  select distinct on (i.iid,e."timestamp") i.iid,i.rid,e."timestamp" ts,
    case when e.game_mode='shooter' then
      case when e.event_type in ('correct_collected','distractor_shot') then 1
           when e.event_type in ('correct_shot','distractor_hit_ship') then -1 end
    end decision
  from public.game_events e join answers i
    on i.rid=e.round_uuid and i.role=e.object_type
    and (i.iid=e.item_uuid or (i.copies=1 and i.word<>'' and lower(btrim(e.word))=i.word))
    and (nullif(btrim(e.word),'') is null or lower(btrim(e.word))=i.word)
  where e.user_id=(select auth.uid()) and e.universe_id=p_universe
    and e."timestamp"<=now() + interval '5 minutes'
    and split_part(e.event_type,'_',1)=i.role
    and e.event_type in ('correct_collected','correct_shot','correct_reached_base',
      'distractor_shot','distractor_hit_ship','distractor_hit_base','distractor_hit_shield','distractor_reached_base')
  order by i.iid,e."timestamp",e.id desc
), ranked as (
  -- A miss or a colour-aided attempt records exposure only. Keep the last
  -- unaided decision until a new explicit decision changes it.
  select *, count(decision) over (partition by iid order by ts) n,
    count(*) filter (where decision=-1) over (partition by iid order by ts) errors,
    case when p_timeline then greatest(-30,least(0,
      (ts at time zone 'Europe/Berlin')::date-(now() at time zone 'Europe/Berlin')::date)) else 0 end dy
  from attempts
), daily as materialized (
  select distinct on (iid,dy) iid,rid,dy,
    case when errors>0 and n=last_error then 3
         when n-coalesce(last_error,0)>=2 then 2 else 1 end state
  from (select *,max(n) filter (where decision=-1) over (partition by iid order by ts) last_error from ranked) s
  order by iid,dy,ts desc
), latest as (
  select distinct on (iid) iid,state from daily order by iid,dy desc
), groups as (
  select c.planet,case when p_theme is not null or p_timeline then c.rid end rid,
    count(*) total,count(l.iid) seen,count(*) filter (where l.state=2) secure,
    count(*) filter (where l.state=3) practice
  from catalog c join answers a using(rid) left join latest l using(iid)
  group by 1,2
)
select jsonb_build_object(
  'today',(now() at time zone 'Europe/Berlin')::date,
  'rows',coalesce((select jsonb_agg(
    jsonb_build_array(g.planet,c.moon,g.rid,c.lvl,g.total,g.seen,g.secure,g.practice)
      || case when p_timeline then jsonb_build_array(c.slug,c.label,c.free) else '[]'::jsonb end
    order by g.planet,c.moon,c.lvl,c.slug)
    from groups g left join catalog c on c.rid=g.rid),'[]'::jsonb),
  'history',case when p_timeline then coalesce((select jsonb_agg(
    jsonb_build_array(rid,iid,dy,state) order by dy) from daily),'[]'::jsonb) else '[]'::jsonb end
);
$$;
revoke all on function public.wordrush_progress(text,text,boolean) from public, anon;
grant execute on function public.wordrush_progress(text,text,boolean) to authenticated;
