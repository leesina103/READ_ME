-- 운영 배포 후 Vault에 readme_push_url(https://readmebook.kr/api/member-push),
-- readme_push_token(서버 MEMBER_PUSH_CRON_SECRET과 같은 전용 난수)을 등록한 뒤 실행한다.
do $$
begin
  if not exists(select 1 from vault.decrypted_secrets where name='readme_push_url' and decrypted_secret ~ '^https://[^/]+/api/member-push$')
    or not exists(select 1 from vault.decrypted_secrets where name='readme_push_token' and length(decrypted_secret)>=32)
  then raise exception '회원 푸시 Vault 설정을 확인하세요'; end if;
end $$;

-- UTC 00:00 = 한국 09:00. 일시 장애 시 5분 간격으로 세 번 더 확인한다.
select cron.schedule('readme-member-push','0,5,10,15 0 * * *',$job$
  delete from private.push_claims where claimed_at<now()-interval '30 days';
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='readme_push_url'),
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name='readme_push_token')),
    body := '{}'::jsonb, timeout_milliseconds := 60000
  );
$job$);
