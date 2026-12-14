-- 신청서 전체 조회 권한을 부여하지 않고 승인된 예약 대조 결과만 운영 자동화에 제공합니다.
alter function public.first_cohort_confirmations() security definer;
