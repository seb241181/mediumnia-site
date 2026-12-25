-- Retour arrière complet de la fermeture automatique, en une seule transaction.
-- Ne touche ni aux commandes, ni aux accès, ni aux remboursements, ni au plafond de
-- stock : si les ventes étaient fermées, elles le restent jusqu'à une décision humaine.
-- L'historique est copié avant suppression.
begin;
do $$begin
 if to_regclass('cron.job') is not null then
  perform cron.unschedule(jobid) from cron.job where jobname='lumia-oracle-guard-v1';
 end if;
end $$;
create table if not exists public.lumia_oracle_guard_archive(
 archived_at timestamptz,incidents jsonb,sales_log jsonb,capture_states jsonb);
insert into public.lumia_oracle_guard_archive
 select now(),
  (select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]') from public.lumia_oracle_incidents i),
  (select coalesce(jsonb_agg(to_jsonb(l) order by l.id),'[]') from public.lumia_oracle_sales_log l),
  (select coalesce(jsonb_agg(to_jsonb(s)),'[]') from public.lumia_oracle_capture_states s);
alter table public.lumia_oracle_guard_archive enable row level security;
revoke all on public.lumia_oracle_guard_archive from public,anon,authenticated,service_role;
drop trigger lumia_oracle_stock_lock on public.lumia_oracle_mode;
drop function public.lumia_oracle_guard_status(),public.lumia_oracle_note_capture(uuid,text),
 public.lumia_oracle_reopen_sales(uuid,text),public.lumia_oracle_resolve_incident(bigint,uuid,text),
 public.lumia_oracle_guard_owner(uuid,text),public.lumia_oracle_stock_lock(),
 public.lumia_oracle_guard_tick(timestamptz),public.lumia_oracle_findings(text,timestamptz);
drop table public.lumia_oracle_sales_log,public.lumia_oracle_incidents,
 public.lumia_oracle_capture_states,public.lumia_oracle_guard;
commit;
