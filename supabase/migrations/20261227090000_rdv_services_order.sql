-- Ordre des séances sur la page de rendez-vous : les plus demandées d'abord.
-- Toutes étaient à 0. Prix, durées, descriptions et réservations inchangés.
-- Retour arrière : sort_order = 0 pour ces mêmes prestations.
update public.booking_services s set sort_order=o.rang
from (values
 ('guidance-de-chemin-de-vie-en-presence',1),('guidance-de-chemin-de-vie-visio',2),
 ('desenvoutement-en-presence',3),('desenvoutement-par-visioconference',4),
 ('comprendre-et-developper-sa-mediumnite-en-presence',5),('comprendre-et-developper-sa-mediumnite-visio',6),
 ('degagement-d-un-lieu-en-presence',7),('degagement-energetique-d-un-lieu-a-distance',8)
) o(slug,rang), public.booking_practitioners p
where p.slug='sebastien-seguin' and s.practitioner_id=p.id and s.slug=o.slug;
