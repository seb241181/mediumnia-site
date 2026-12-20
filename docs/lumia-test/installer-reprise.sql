-- Manuel hors migrations. Ne pas exécuter sans validation de la cible et du secret.
-- La clé de reprise dédiée, sans aucun droit Supabase, reste dans Vault.
do $install$
declare mode text; target text;
begin
 select environment into strict mode from public.lumia_oracle_mode where singleton;
 select decrypted_secret into strict target from vault.decrypted_secrets where name='lumia_worker_origin';
 if target is null or not (
    (mode='sandbox' and target ~ '^https://mediumia-lumia-test-[a-z0-9-]+[.]vercel[.]app$') or
    (mode='live' and target='https://mediumia.fr')
 ) then raise exception 'unexpected_origin'; end if;
 if not exists(select from vault.decrypted_secrets where name='lumia_worker_token' and length(decrypted_secret)>=32)
 or exists(select from cron.job where jobname='lumia-oracle-recovery-v1')
 then raise exception 'missing_secret_or_duplicate';end if;
 -- Pin the validated origin and mode. Never take a URL from a receipt.
 perform cron.schedule('lumia-oracle-recovery-v1','*/2 * * * *',format($job$
  select net.http_post(
    url:=%L,
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||decrypted_secret),
    body:='{}'::jsonb,timeout_milliseconds:=30000
  ) from vault.decrypted_secrets where name='lumia_worker_token' and length(decrypted_secret)>=32
    and exists(select from public.lumia_oracle_receipts r join public.lumia_oracle_mode m using(environment)
      where m.singleton and r.environment=%L and not r.finished and r.attempts<8 and r.next_at<=now())
 $job$,target||'/api/rdv-config?oraclePurchaseAction=recover',mode));
end $install$;
