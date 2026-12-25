-- Manuel, après la migration 20261225120000_oracle_sales_guard.sql.
-- Un contrôle toutes les 2 minutes, dans la base : ne dépend ni de Claude ni de Vercel.
do $$begin
 if exists(select from cron.job where jobname='lumia-oracle-guard-v1') then raise exception 'duplicate'; end if;
 perform cron.schedule('lumia-oracle-guard-v1','*/2 * * * *','select public.lumia_oracle_guard_tick()');
end $$;
