-- Newsletter : profils proposés par le formulaire du site (« Je suis… »).
-- Référentiel côté site : wesafe-dashboard/src/lib/newsletter.js (garder aligné).

-- Supprime toute contrainte CHECK existante portant sur la colonne role,
-- quel que soit son nom (la table a été créée hors migrations).
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = any (con.conkey)
    where con.conrelid = 'public.newsletter_subscribers'::regclass
      and con.contype = 'c'
      and att.attname = 'role'
  loop
    execute format('alter table public.newsletter_subscribers drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.newsletter_subscribers
  add constraint newsletter_subscribers_role_check
  check (role is null or role in ('candidat', 'debutant', 'company', 'center', 'trainer', 'other'));
