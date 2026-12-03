-- Protect sessions that were already released, while allowing an unreleased
-- future session to be moved into the past for schedule maintenance or tests.
create or replace function private.prevent_published_session_schedule_changes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if clock_timestamp() >= (old.event_date + old.starts_at) at time zone 'Europe/London'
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
