-- Création de formation : « new row violates row-level security policy for
-- table "trainings" » (42501) à l'insert ... returning (.insert().select()).
-- La politique de lecture passait uniquement par can_view_training(id), qui
-- relit trainings par son id : une fonction stable ne voit pas la ligne que la
-- même requête vient d'insérer, donc le retour était refusé.
-- Correctif : le centre propriétaire est reconnu directement sur la colonne
-- center_id de la ligne (visible pendant l'insert). Idempotent.

drop policy if exists "Formations : publiques si publiables ; centre, formateurs assignés, admin"
	on public.trainings;

create policy "Formations : publiques si publiables ; centre, formateurs assignés, admin"
	on public.trainings for select
	to anon, authenticated
	using (center_id = auth.uid() or public.can_view_training(id));
