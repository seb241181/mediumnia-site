-- Plafond de consommation IA de « L'Enveloppe des Possibles » ramené à 15 $.
-- Même garde-fou qu'avant (réservation sous verrou, puis coût réel) : seul le montant change.
-- Sans effet sur une campagne dont le plafond aurait déjà été réglé plus bas à la main.
alter table public.mediumia_campaigns alter column ai_budget_microusd set default 15000000;

update public.mediumia_campaigns
   set ai_budget_microusd = 15000000, updated_at = now()
 where slug = 'enveloppe-des-possibles' and ai_budget_microusd > 15000000;
