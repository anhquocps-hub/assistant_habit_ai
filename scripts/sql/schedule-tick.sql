-- Phase 1, step 10: call /api/cron/tick every minute from Supabase.
-- Run in Supabase Dashboard -> SQL Editor. DO NOT commit real values.
--
-- Before running:
--   1. Dashboard -> Database -> Extensions: enable "pg_cron" and "pg_net".
--   2. Replace <APP_URL> with your Vercel URL (e.g. https://assistant-habit-ai.vercel.app)
--   3. Replace <CRON_SECRET> with the same value as CRON_SECRET on Vercel.

-- Store the secret in Supabase Vault instead of inside the job definition.
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

select cron.schedule(
  'tick-every-minute',
  '* * * * *',
  $$
  select net.http_post(
    url := '<APP_URL>/api/cron/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);

-- Check it runs (wait a couple of minutes):
--   select jobid, status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
--   select id, status_code, content from net._http_response order by created desc limit 5;
--
-- To stop:   select cron.unschedule('tick-every-minute');
-- To change the secret:  select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<NEW>');
