-- Preserve every saved timetable mutation so a later change can be traced to
-- its actor, time, version and complete before/after court assignments.
create table public.timetable_change_log (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  actor_id uuid,
  actor_role text not null,
  changed_at timestamptz not null default clock_timestamp(),
  old_version integer,
  new_version integer,
  old_timetable jsonb,
  new_timetable jsonb
);

comment on table public.timetable_change_log is
  'Append-only record of every successful write to a saved session timetable.';

create index timetable_change_log_session_changed_idx
  on public.timetable_change_log (session_id, changed_at desc);

alter table public.timetable_change_log enable row level security;
revoke all on table public.timetable_change_log
  from public, anon, authenticated, service_role;
grant select on public.timetable_change_log to authenticated;

create policy "Club admins can read timetable change history"
  on public.timetable_change_log
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles as profile
      where profile.id = (select auth.uid())
        and profile.is_committee_admin
    )
  );

create or replace function private.audit_timetable_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  v_old_timetable jsonb;
  v_new_timetable jsonb;
  v_session_id uuid;
  v_old_version integer;
  v_new_version integer;
begin
  if tg_op <> 'INSERT' then
    v_old_timetable := jsonb_build_object(
      'session_id', old.session_id,
      'court_schedule', old.court_schedule,
      'generated_by', old.generated_by,
      'generated_at', old.generated_at
    );
    v_old_version := old.version;
  end if;

  if tg_op <> 'DELETE' then
    v_new_timetable := jsonb_build_object(
      'session_id', new.session_id,
      'court_schedule', new.court_schedule,
      'generated_by', new.generated_by,
      'generated_at', new.generated_at
    );
    v_new_version := new.version;
  end if;

  v_session_id := case
    when tg_op = 'DELETE' then old.session_id
    else new.session_id
  end;

  insert into public.timetable_change_log (
    session_id,
    operation,
    actor_id,
    actor_role,
    old_version,
    new_version,
    old_timetable,
    new_timetable
  ) values (
    v_session_id,
    tg_op,
    (select auth.uid()),
    coalesce((select auth.jwt() ->> 'role'), current_user),
    v_old_version,
    v_new_version,
    v_old_timetable,
    v_new_timetable
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.audit_timetable_change()
  from public, anon, authenticated;

create trigger audit_timetable_change
  after insert or update or delete on public.session_timetables
  for each row execute function private.audit_timetable_change();
