-- Puddling annotator: database schema for Supabase (Postgres 15+).
-- Run once in the Supabase SQL editor on a new project. It is safe to re-run:
-- it drops and re-creates only its own triggers, functions, views and policies, never tables or data.
--
-- Access: only signed-in users listed in public.annotators can read or write anything.
-- Intake and export scripts use the project's secret key, which bypasses these rules.

-- People ----------------------------------------------------------------------------------------

create table if not exists public.annotators (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  inat_login   text,
  added_at     timestamptz not null default now()
);

create or replace function public.is_annotator() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.annotators where user_id = auth.uid()) $$;

-- iNaturalist data (written only by intake/upload.py) -------------------------------------------

create table if not exists public.snapshots (
  id           text primary key,          -- e.g. 2026-11-27T1530Z
  retrieved_at timestamptz not null,
  manifest     jsonb not null,
  uploaded_at  timestamptz not null default now()
);

create table if not exists public.observations (
  id             bigint primary key,      -- iNaturalist observation id
  sources        text[] not null,         -- why it is in the sample, e.g. {23279=yes,comment}
  record         jsonb not null,          -- trimmed iNat record from the latest snapshot that has it
  observed_on    date,
  taxon_name     text,
  user_login     text,
  first_snapshot text not null references public.snapshots (id),
  last_snapshot  text not null references public.snapshots (id),
  in_latest      boolean not null default true  -- false if the latest snapshot no longer finds it or leaves it out
);

-- Annotations -----------------------------------------------------------------------------------

create table if not exists public.annotations (
  observation_id   bigint primary key references public.observations (id),
  form_version     text not null,
  answers          jsonb not null default '{}'::jsonb,
  status           text not null default 'annotated' check (status in ('annotated', 'checked')),
  needs_discussion boolean not null default false,
  annotated_by     uuid references public.annotators (user_id),  -- last person to change the values
  annotated_at     timestamptz,
  checked_by       uuid references public.annotators (user_id),
  checked_at       timestamptz,
  revision         integer not null default 1,                   -- for detecting simultaneous edits
  updated_by       uuid references public.annotators (user_id),
  updated_at       timestamptz not null default now(),
  constraint checked_has_checker check ((status = 'checked') = (checked_by is not null)),
  constraint checker_is_someone_else check (checked_by is null or checked_by <> annotated_by)
);

create table if not exists public.annotation_history (
  id             bigserial primary key,
  observation_id bigint not null,
  revision       integer,
  action         text not null,           -- insert, update, delete
  changed_by     uuid,
  changed_at     timestamptz not null default now(),
  old_row        jsonb,
  new_row        jsonb
);
create index if not exists annotation_history_obs on public.annotation_history (observation_id, id);

create table if not exists public.notes (
  id             bigserial primary key,
  observation_id bigint not null references public.observations (id),
  author         uuid not null default auth.uid() references public.annotators (user_id),
  created_at     timestamptz not null default now(),
  body           text not null check (length(btrim(body)) > 0)
);
create index if not exists notes_obs on public.notes (observation_id, id);

-- Rules the page can't get around ---------------------------------------------------------------
-- Who annotated and who checked always come from the signed-in user, never from what the page sends.
-- Changing the values or the form version undoes a check. Nobody can check their own annotation.

create or replace function public.annotations_before_write() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.revision     := 1;
    new.status       := 'annotated';
    new.annotated_by := me;
    new.annotated_at := now();
    new.checked_by   := null;
    new.checked_at   := null;
  else
    if new.observation_id <> old.observation_id then
      raise exception 'observation_id cannot change';
    end if;
    new.revision     := old.revision + 1;
    new.annotated_by := old.annotated_by;
    new.annotated_at := old.annotated_at;
    new.checked_by   := old.checked_by;
    new.checked_at   := old.checked_at;

    if new.answers is distinct from old.answers or new.form_version is distinct from old.form_version then
      new.annotated_by := me;
      new.annotated_at := now();
      new.status       := 'annotated';
      new.checked_by   := null;
      new.checked_at   := null;
    elsif new.status = 'checked' and old.status <> 'checked' then
      if me is not distinct from old.annotated_by then
        raise exception 'You can''t check your own annotation.' using errcode = 'P0001';
      end if;
      new.checked_by := me;
      new.checked_at := now();
    elsif new.status = 'annotated' and old.status = 'checked' then
      new.checked_by := null;
      new.checked_at := null;
    end if;
  end if;
  new.updated_by := me;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.annotations_after_write() returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.annotation_history (observation_id, revision, action, changed_by, old_row, new_row)
  values (
    coalesce(new.observation_id, old.observation_id),
    case when tg_op = 'DELETE' then old.revision else new.revision end,
    lower(tg_op),
    auth.uid(),
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end
  );
  return null;
end;
$$;

drop trigger if exists annotations_before_write on public.annotations;
create trigger annotations_before_write
  before insert or update on public.annotations
  for each row execute function public.annotations_before_write();

drop trigger if exists annotations_after_write on public.annotations;
create trigger annotations_after_write
  after insert or update or delete on public.annotations
  for each row execute function public.annotations_after_write();

-- The list the page shows -----------------------------------------------------------------------

drop view if exists public.queue;
create view public.queue with (security_invoker = true) as
select
  o.id,
  o.observed_on,
  o.taxon_name,
  o.user_login,
  o.sources,
  o.in_latest,
  o.record #>> '{photos,0,url}' as thumb_url,
  a.status,
  a.needs_discussion,
  a.annotated_by,
  a.annotated_at,
  a.checked_by,
  a.checked_at,
  a.revision,
  a.updated_at,
  (select count(*) from public.notes n where n.observation_id = o.id) as note_count
from public.observations o
left join public.annotations a on a.observation_id = o.id;

-- Access rules ----------------------------------------------------------------------------------

alter table public.annotators         enable row level security;
alter table public.snapshots          enable row level security;
alter table public.observations       enable row level security;
alter table public.annotations        enable row level security;
alter table public.annotation_history enable row level security;
alter table public.notes              enable row level security;

drop policy if exists annotators_read on public.annotators;
create policy annotators_read on public.annotators
  for select to authenticated using (public.is_annotator());

drop policy if exists snapshots_read on public.snapshots;
create policy snapshots_read on public.snapshots
  for select to authenticated using (public.is_annotator());

drop policy if exists observations_read on public.observations;
create policy observations_read on public.observations
  for select to authenticated using (public.is_annotator());

drop policy if exists annotations_read on public.annotations;
create policy annotations_read on public.annotations
  for select to authenticated using (public.is_annotator());

drop policy if exists annotations_insert on public.annotations;
create policy annotations_insert on public.annotations
  for insert to authenticated with check (public.is_annotator());

drop policy if exists annotations_update on public.annotations;
create policy annotations_update on public.annotations
  for update to authenticated using (public.is_annotator()) with check (public.is_annotator());
-- No delete policy: annotations can't be deleted from the page.

drop policy if exists history_read on public.annotation_history;
create policy history_read on public.annotation_history
  for select to authenticated using (public.is_annotator());
-- No write policies: only the trigger writes history.

drop policy if exists notes_read on public.notes;
create policy notes_read on public.notes
  for select to authenticated using (public.is_annotator());

drop policy if exists notes_insert on public.notes;
create policy notes_insert on public.notes
  for insert to authenticated with check (public.is_annotator() and author = auth.uid());
-- No update or delete policies: notes are append-only.

-- Table privileges, stated outright rather than relying on the project's defaults (newer Supabase
-- projects may not grant anything on new tables). Row-level security then narrows what each user sees.

-- Signed-out visitors get nothing.
revoke all on public.annotators, public.snapshots, public.observations, public.annotations,
              public.annotation_history, public.notes, public.queue from anon;

-- Signed-in users: exactly what the page needs, and nothing that could bypass the history.
revoke all on public.annotators, public.snapshots, public.observations, public.annotations,
              public.annotation_history, public.notes, public.queue from authenticated;
grant usage on schema public to authenticated;
grant select on public.annotators, public.snapshots, public.observations, public.annotation_history,
                public.queue to authenticated;
grant select, insert, update on public.annotations to authenticated;
grant select, insert on public.notes to authenticated;
grant usage on sequence public.notes_id_seq to authenticated;
grant execute on function public.is_annotator() to authenticated;

-- The intake upload and the export use the secret key (service_role), which skips row-level security
-- but still needs table privileges.
grant usage on schema public to service_role;
grant all on public.annotators, public.snapshots, public.observations, public.annotations,
             public.annotation_history, public.notes, public.queue to service_role;
grant usage, select on all sequences in schema public to service_role;
