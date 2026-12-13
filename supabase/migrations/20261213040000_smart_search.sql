-- Shelf smart search: what's inside files and photos, not only their names.
--   * search_index holds one row per file: labels (objects and scenes an in-browser image model saw), colors,
--     text (OCR from images and scans, and text pulled out of PDF, Word, Excel, PowerPoint and text files),
--     and a 512-number image fingerprint (MobileCLIP) for "meaning" search.
--   * All of it is made in the owner's browser. No file contents go to any outside service.
--   * You can read a row only if you can see its file (your own, or one shared with you: files RLS decides).
--     Only the file's owner can write it. OAuth (MCP) tokens can't touch it.
--   * smart_search(q, vec) runs as the caller, so RLS on files and search_index applies to every result.

create extension if not exists vector with schema extensions;

create table if not exists public.search_index (
  file_id uuid primary key references public.files (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  version smallint not null default 1,
  labels text not null default '' check (char_length(labels) <= 4000),
  colors text not null default '' check (char_length(colors) <= 400),
  content text not null default '' check (char_length(content) <= 200000),
  embedding extensions.vector(512),
  indexed_at timestamptz not null default now(),
  fts tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, labels || ' ' || colors), 'A') ||
    setweight(to_tsvector('english'::regconfig, left(content, 200000)), 'C')
  ) stored
);
create index if not exists search_index_owner on public.search_index (owner);
create index if not exists search_index_fts on public.search_index using gin (fts);
create index if not exists search_index_embedding on public.search_index using hnsw (embedding extensions.vector_cosine_ops);

alter table public.search_index enable row level security;

drop policy if exists search_index_select on public.search_index;
create policy search_index_select on public.search_index for select to authenticated using (
  owner = (select auth.uid()) or exists (select 1 from public.files f where f.id = search_index.file_id)
);
drop policy if exists search_index_insert on public.search_index;
create policy search_index_insert on public.search_index for insert to authenticated with check (
  owner = (select auth.uid()) and exists (select 1 from public.files f where f.id = search_index.file_id and f.owner = (select auth.uid()))
);
drop policy if exists search_index_update on public.search_index;
create policy search_index_update on public.search_index for update to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and exists (select 1 from public.files f where f.id = search_index.file_id and f.owner = (select auth.uid())));
drop policy if exists search_index_delete on public.search_index;
create policy search_index_delete on public.search_index for delete to authenticated using (owner = (select auth.uid()));
drop policy if exists search_index_no_oauth on public.search_index;
create policy search_index_no_oauth on public.search_index as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);

grant select, insert, update, delete on public.search_index to authenticated;

-- Search. Words match as prefixes ("do" finds "dog"), English stemming ("dogs" finds "dog").
-- With p_vec (the query's text fingerprint, made in the browser), photos that look like the query also come back.
create or replace function public.smart_search(p_q text, p_vec extensions.vector(512) default null, p_min real default 0.2, p_limit int default 80)
returns table (file_id uuid, score real, matched text, snippet text)
language plpgsql stable security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  ws text[];
  one tsquery;
  tsq tsquery;
  lim int := least(greatest(coalesce(p_limit, 80), 1), 200);
begin
  -- Each word as a prefix. Short words that English search ignores ("do", "ca") still count while you type the last one.
  ws := array(select w from regexp_split_to_table(lower(left(coalesce(p_q, ''), 200)), '[^[:alnum:]]+') w where w <> '' limit 12);
  for i in 1 .. coalesce(array_length(ws, 1), 0) loop
    one := to_tsquery('english'::regconfig, ws[i] || ':*');
    if numnode(one) = 0 and i = array_length(ws, 1) then one := to_tsquery('simple'::regconfig, ws[i] || ':*'); end if;
    if numnode(one) > 0 then tsq := case when tsq is null then one else tsq && one end; end if;
  end loop;
  if tsq is not null and numnode(tsq) = 0 then tsq := null; end if;

  return query
  with t as (
    select si.file_id, ts_rank(si.fts, tsq)::real as r, si.labels, si.colors, si.content
    from public.search_index si
    join public.files f on f.id = si.file_id and f.ready and f.trashed_at is null
    where tsq is not null and si.fts @@ tsq
    order by 2 desc limit lim
  ), v as (
    select si.file_id, (1 - (si.embedding operator(extensions.<=>) p_vec))::real as sim
    from public.search_index si
    join public.files f on f.id = si.file_id and f.ready and f.trashed_at is null
    where p_vec is not null and si.embedding is not null
    order by si.embedding operator(extensions.<=>) p_vec limit 60
  )
  select coalesce(t.file_id, vv.file_id),
         (coalesce(t.r, 0) * 10 + greatest(coalesce(vv.sim, 0) - p_min, 0) * 20)::real,
         case when t.file_id is null then 'looks'
              when to_tsvector('english'::regconfig, t.labels) @@ tsq then 'labels'
              when to_tsvector('english'::regconfig, t.colors) @@ tsq then 'colors'
              else 'text' end,
         case when t.file_id is not null and t.content <> ''
                   and not to_tsvector('english'::regconfig, t.labels || ' ' || t.colors) @@ tsq
              then ts_headline('english'::regconfig, left(t.content, 20000), tsq, 'StartSel=[[, StopSel=]], MaxWords=16, MinWords=6, MaxFragments=1, FragmentDelimiter=" … "')
              else null end
  from t full join (select v.file_id, v.sim from v where v.sim >= p_min) vv on vv.file_id = t.file_id
  order by 2 desc
  limit lim;
end $$;

revoke all on function public.smart_search(text, extensions.vector, real, int) from public, anon;
grant execute on function public.smart_search(text, extensions.vector, real, int) to authenticated;
