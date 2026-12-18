-- 기존 체크 키를 유지하고 합쳐진 항목의 기록도 남긴다.
update private.guide_check_items as i set label = v.label
from (values
  ('water', '물, 간식(사탕, 초콜릿) 챙기기'),
  ('entry_time', '장소 입실 시간 및 입장 방법 확인하기'),
  ('room', '테이블·의자 정돈 및 자리별 준비물 배치하기'),
  ('audio', '블루투스 스피커 연결 및 조명·음량 조절하기'),
  ('follow_up', '토의 2일 전까지 참여자 사전 답변 읽고 꼬리질문 메모하기')
) as v(item, label)
where i.item = v.item and not i.removed;

update private.guide_check_items set removed = true
where item in ('snacks', 'entry_method', 'seats', 'lighting') and not removed;

insert into private.guide_check_items (item, stage, label)
values ('recording', 5, '토의 녹음 파일 운영진에게 전달하기');
