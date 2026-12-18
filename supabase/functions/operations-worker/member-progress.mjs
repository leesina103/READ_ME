import { first, cohortData } from './cohorts.mjs';
import { readText, taskField, title } from './domain.mjs';

export async function syncConfirmedMembers({ config = first, db, query, notion, state, save }) {
  const candidates = await cohortData(db, config, 'confirmations');
  if (!candidates.length) return;
  const members = await query(config.members);
  let pending = false;
  for (const row of candidates) {
    const key = 'confirmed:' + config.number + ':' + row.application_id;
    if (members.some(m => memberName(readText(m.properties['이름'])) === memberName(row.name))) {
      await save(key, { status: 'existing' });
      continue;
    }
    // 전환 예약에는 인터뷰가 없으므로 승인만으로 입금을 추정하지 않습니다.
    let payment = {};
    if (row.booking_id !== null) {
      const tasks = await query(config.tasks, { property: '예약 ID', rich_text: { equals: row.booking_id } });
      if (tasks.length !== 1) continue;
      const p = tasks[0].properties;
      if (!p['입금 확인']?.checkbox || readText(p['참여자 이름']).trim() !== row.name || (p['상태']?.status ?? p['상태']?.select)?.name === '취소') continue;
      payment = { '회비 납부': { select: { name: '납부' } }, '가입 신청서 링크 발송 (4-2번)': { checkbox: p[taskField(p, '가입 안내')]?.checkbox === true } };
    }
    // 응답이 끊기면 다음 실행에서 명단을 다시 확인하고 중복 생성을 막습니다.
    if (await state(key)) {
      pending = true;
      continue;
    }
    await save(key, { status: 'pending' });
    const page = await notion('pages', 'POST', {
      parent: { type: 'data_source_id', data_source_id: config.members },
      properties: {
        '이름': title(row.name), '역할': { select: { name: '회원' } }, '모임': { select: { name: row.meeting } },
        '참여 상태': { select: { name: '확정' } }, ...payment,
        '웹 가입 링크 발송 (6번)': { checkbox: false }
      }
    });
    await save(key, { status: 'created', pageId: page.id });
  }
  if (pending) throw new Error('확정 회원 생성 결과 확인 필요');
}

const interval = 60 * 60 * 1000;

function memberName(value) {
  const name = value?.trim().normalize('NFC');
  // 운영자가 1기 관리자 명단과 대조해 확인한 표기입니다.
  return name === '오월(이서진)' ? '이서진' : name;
}

export async function syncMemberProgress({ config = first, now, state, save, db, query, notion }) {
  const checkpoint = 'member-progress:' + config.number;
  const last = await state(checkpoint);
  if (last && now - last.at < interval) return;

  const [members, invitations] = await Promise.all([
    query(config.members),
    cohortData(db, config, 'member_progress')
  ]);
  let updated = 0;
  for (const member of members) {
    const name = memberName(readText(member.properties['이름']));
    if (!name || members.filter(row => memberName(readText(row.properties['이름'])) === name).length !== 1) continue;
    const matches = invitations.filter(row => memberName(row.name) === name);
    if (matches.length !== 1 || !matches[0].joined) continue;
    const properties = {};
    const joined = '웹 가입 완료 (6번 후)' in member.properties ? '웹 가입 완료 (6번 후)' : '웹 가입 완료';
    const introduced = '멤버 소개 작성 완료 (7번 후)' in member.properties ? '멤버 소개 작성 완료 (7번 후)' : '멤버 소개 작성 완료';
    if (!member.properties[joined].checkbox) properties[joined] = { checkbox: true };
    if (matches[0].introduced && !member.properties[introduced].checkbox) {
      properties[introduced] = { checkbox: true };
    }
    if (Object.keys(properties).length) {
      await notion('pages/' + member.id, 'PATCH', { properties });
      updated++;
    }
  }
  await save(checkpoint, { at: now, updated });
}
