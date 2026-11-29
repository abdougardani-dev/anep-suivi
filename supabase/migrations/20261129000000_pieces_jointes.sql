-- Scan joint à chaque attachement et à chaque décompte (document signé).
alter table public.attachements add column if not exists scan_path text;
alter table public.decomptes add column if not exists scan_path text;

-- Pièces jointes libres, par onglet de la fiche marché (plusieurs fichiers par onglet).
create table public.pieces_jointes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  marche_id uuid not null references public.marches (id) on delete cascade,
  onglet text not null,              -- identifiant de l'onglet : apercu, intervenants, delais, pv…
  nom text not null,                 -- nom du fichier tel que déposé
  chemin text not null,              -- fichier dans le bucket « scans » : <user_id>/<marche_id>/pieces/...
  taille bigint not null default 0,  -- en octets
  created_at timestamptz not null default now()
);
create index pieces_jointes_marche_idx on public.pieces_jointes (marche_id, onglet);

create trigger pieces_jointes_proprietaire before insert or update on public.pieces_jointes
  for each row execute function public.verifier_proprietaire_marche();

alter table public.pieces_jointes enable row level security;
create policy "pieces_jointes_select_proprietaire" on public.pieces_jointes for select to authenticated
  using (user_id = (select auth.uid()));
create policy "pieces_jointes_insert_proprietaire" on public.pieces_jointes for insert to authenticated
  with check (user_id = (select auth.uid()) and chemin like (select auth.uid())::text || '/%');
create policy "pieces_jointes_update_proprietaire" on public.pieces_jointes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and chemin like (select auth.uid())::text || '/%');
create policy "pieces_jointes_delete_proprietaire" on public.pieces_jointes for delete to authenticated
  using (user_id = (select auth.uid()));
