// 기본 실행은 조회만 합니다. --apply를 붙이면 누락된 속성만 추가합니다.
import { pathToFileURL } from 'node:url';
import { cohorts } from '../supabase/functions/operations-worker/cohorts.mjs';
import { LEDGER } from '../supabase/functions/operations-worker/domain.mjs';

const fields = (type, names) => Object.fromEntries(names.map(name => [name, { [type]: {} }]));
const select = (...names) => ({ select: { options: names.map(name => ({ name })) } });
const relation = data_source_id => ({ relation: { data_source_id, type: 'single_property', single_property: {} } });

export function schemaPlan(c) {
  const rounds = c.rounds.map((id, i) => [id, {
    ...fields('rich_text', ['중복 방지 키', '모임명']),
    '구분': select('회차', '마무리', '파티 일정'), '회차': { number: { format: 'number' } },
    ...fields('date', ['사전 질문 안내 예정', '사전 질문 마감 알림 예정', '모임 전날 안내 예정', '실천과 기록 안내 예정', '실천·기록 마감 알림 예정']),
    ...(i === 1 ? { '회차 후기 요청': { checkbox: {} }, '회차 후기 요청 예정': { date: {} } } : {}),
    ...(i === 3 ? {
      ...fields('checkbox', ['파티 일정 확정', '파티 초대', '전체 후기 요청', '파티 후기 요청']),
      ...fields('date', ['파티 신청 기한', '파티 초대 예정', '전체 후기 요청 예정', '파티 후기 요청 예정']),
      '파티 장소': { rich_text: {} }, '파티 초대 대상': select('대상', '제외'), '파티 출석': select('참석', '결석')
    } : {})
  }]);
  return [
    [c.tasks, {
      ...fields('rich_text', ['예약 ID', '중복 방지 키', '대상자', '메시지 초안', '다음 행동', '다음 메시지 초안']),
      '구분': select('참여자'), '상태': select('할 일', '완료', '취소'), '단계': select('예약 안내', '전날 확인', '30분 전 안내'),
      '기한': { date: {} }, '마지막 알림': { date: {} }, 'Meet 링크': { url: {} }, '회원': relation(c.members)
    }],
    [c.board, { '중복 방지 키': { rich_text: {} }, '기수': select(c.label) }],
    ...rounds, [LEDGER, { [c.memberField]: relation(c.members) }]
  ];
}

export async function prepare(config, request, apply = false) {
  const missing = [];
  for (const [id, expected] of schemaPlan(config)) {
    const { properties } = await request(id);
    const additions = {};
    for (const [key, field] of Object.entries(expected)) {
      const current = properties[key];
      if (!current) additions[key] = field;
      else if (!(current.type in field) || (field.relation && field.relation.data_source_id !== current.relation.data_source_id)) {
        throw new Error(id + ' · ' + key + ' 형식이나 연결 대상 확인 필요');
      }
    }
    if (Object.keys(additions).length) missing.push([id, additions]);
  }
  if (apply && missing.length) {
    for (const [id, properties] of missing) await request(id, { properties });
    if ((await prepare(config, request)).length) throw new Error('추가한 속성을 다시 확인하세요.');
  }
  return missing;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = cohorts.find(c => c.number === Number(process.argv[2]) && c.rounds.length === 4);
  const token = process.env.OPS_NOTION_TOKEN;
  if (!config || !token) throw new Error('기수 번호와 OPS_NOTION_TOKEN을 확인하세요.');
  const apply = process.argv.includes('--apply');
  const changes = await prepare(config, async (id, patch) => {
    const result = await fetch('https://api.notion.com/v1/data_sources/' + id, {
      method: patch ? 'PATCH' : 'GET', body: JSON.stringify(patch),
      headers: { 'Notion-Version': '2025-09-03', Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
    });
    if (!result.ok) throw new Error(id + ' 조회 또는 추가 실패 HTTP ' + result.status);
    return result.json();
  }, apply);
  for (const [id, props] of changes) console.log(id, apply ? '추가 확인' : '추가 예정', Object.keys(props).join(', '));
  if (!changes.length) console.log(config.label, '누락된 자동화 속성 없음');
}
