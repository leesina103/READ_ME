-- 한국 시간 매일 08:50(전날 GMT 23:50). 기존 GitHub 예약과 겹치지 않도록 처음에는 중지 상태로 등록합니다.
-- Vault에 readme_monitor_github_token을 저장한 뒤 아래 작업을 시험합니다.
do $setup$
declare
  monitor_id bigint;
begin
  if exists (select 1 from cron.job where jobname = 'readme-browser-monitor') then
    raise exception '이미 등록된 웹페이지 점검 예약을 확인하세요';
  end if;
  monitor_id := cron.schedule('readme-browser-monitor', '50 23 * * *', $job$
    do $dispatch$
    declare
      github_token text;
    begin
      select decrypted_secret into strict github_token
        from vault.decrypted_secrets where name = 'readme_monitor_github_token';
      perform net.http_post(
        url := 'https://api.github.com/repos/leesina103/READ_ME/actions/workflows/readme-monitor.yml/dispatches',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || github_token,
          'User-Agent', 'readme-browser-monitor',
          'Accept', 'application/vnd.github+json',
          'Content-Type', 'application/json'
        ),
        body := '{"ref":"main"}'::jsonb,
        timeout_milliseconds := 30000
      );
    end $dispatch$;
  $job$);
  perform cron.alter_job(monitor_id, active := false);
end $setup$;

-- 시험 실행은 아래 한 줄만 실행합니다. 당일 발송된 메일은 다시 보내지 않습니다.
-- do $$ begin execute (select command from cron.job where jobname = 'readme-browser-monitor'); end $$;
-- GitHub Actions 실행 성공과 monitor:latest의 다섯 항목을 확인하고 기존 예약을 제거한 뒤 활성화합니다.
-- select cron.alter_job(jobid, active := true) from cron.job where jobname = 'readme-browser-monitor';
