-- Documents scannés : le fichier n'est plus conservé, seules ses données le sont (titre, date, résumé, texte).
-- Les lignes déjà créées avec un fichier (chemin renseigné) restent valides.
alter table public.pieces_jointes alter column chemin drop not null;
alter table public.pieces_jointes
  add column if not exists type_document text not null default '',
  add column if not exists date_document date,
  add column if not exists reference text not null default '',
  add column if not exists resume text not null default '',
  add column if not exists texte text not null default '';

drop policy if exists "pieces_jointes_insert_proprietaire" on public.pieces_jointes;
drop policy if exists "pieces_jointes_update_proprietaire" on public.pieces_jointes;
create policy "pieces_jointes_insert_proprietaire" on public.pieces_jointes for insert to authenticated
  with check (user_id = (select auth.uid()) and (chemin is null or chemin like (select auth.uid())::text || '/%'));
create policy "pieces_jointes_update_proprietaire" on public.pieces_jointes for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (chemin is null or chemin like (select auth.uid())::text || '/%'));
