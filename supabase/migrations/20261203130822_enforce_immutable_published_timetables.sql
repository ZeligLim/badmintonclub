-- Enforce the release boundary at the table, including writes made by the
-- service-role save function and audited admin repair RPCs. The earlier guard
-- trusted a caller-settable transaction flag and exempted service_role, so
-- refreshes and repair endpoints could still rewrite a released timetable.
create or replace function private.prevent_published_timetable_changes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_event_date date;
  v_starts_at time;
  v_session_id uuid;
begin
  -- UPDATE must protect both the timetable being moved and its destination.
  -- Otherwise changing session_id could evade the source row's release lock.
  for v_session_id in
    select distinct target.session_id
    from (values
      (old.session_id),
      (case when tg_op = 'UPDATE' then new.session_id else null::uuid end)
    ) as target(session_id)
    where target.session_id is not null
  loop
    select session.event_date, session.starts_at
    into v_event_date, v_starts_at
    from public.sessions as session
    where session.id = v_session_id;

    if found
      and clock_timestamp() >= (v_event_date + v_starts_at) at time zone 'Europe/London'
        - private.timetable_release_interval() then
      raise exception using
        errcode = 'P0001',
        message = 'The timetable has already been released to players and can no longer be changed.';
    end if;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_published_timetable_changes()
  from public, anon, authenticated;

drop trigger if exists prevent_published_timetable_changes
  on public.session_timetables;

create trigger prevent_published_timetable_changes
  before update or delete on public.session_timetables
  for each row execute function private.prevent_published_timetable_changes();

-- Keep the trusted writer, but remove its old bypass flag. It can still create
-- the first saved timetable for a session; an upsert against an existing
-- released row now reaches the same table trigger and is rejected.
create or replace function public.save_session_timetable(
  p_session_id uuid,
  p_court_schedule jsonb,
  p_generated_by uuid default null
)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_version integer;
begin
  insert into public.session_timetables as saved (
    session_id, court_schedule, generated_by, generated_at, version
  )
  values (p_session_id, p_court_schedule, p_generated_by, now(), 1)
  on conflict (session_id) do update
    set court_schedule = excluded.court_schedule,
        generated_by = excluded.generated_by,
        generated_at = now(),
        version = saved.version + 1
  returning version into v_version;

  return v_version;
end;
$$;

revoke all on function public.save_session_timetable(uuid, jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.save_session_timetable(uuid, jsonb, uuid)
  to service_role;

-- Session date/time and court setup determine how the saved games are
-- interpreted. Prevent privileged publishing or admin paths from moving the
-- release boundary after it has passed (including moving the session later to
-- make the timetable appear unlocked again).
create or replace function private.prevent_published_session_schedule_changes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if clock_timestamp() >= (old.event_date + old.starts_at) at time zone 'Europe/London'
    - private.timetable_release_interval()
    or clock_timestamp() >= (new.event_date + new.starts_at) at time zone 'Europe/London'
    - private.timetable_release_interval() then
    raise exception using
      errcode = 'P0001',
      message = 'The published session schedule can no longer be changed.';
  end if;

  return new;
end;
$$;

revoke all on function private.prevent_published_session_schedule_changes()
  from public, anon, authenticated;

drop trigger if exists prevent_published_session_schedule_changes
  on public.sessions;

create trigger prevent_published_session_schedule_changes
  before update of event_date, starts_at, duration_minutes, court_count, capacity
  on public.sessions
  for each row execute function private.prevent_published_session_schedule_changes();
