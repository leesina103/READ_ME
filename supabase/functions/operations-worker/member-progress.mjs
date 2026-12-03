import { MEMBERS, readText } from './domain.mjs';

const checkpoint = 'member-progress:1';
const interval = 60 * 60 * 1000;

function memberName(value) {
  const name = value?.trim().normalize('NFC');
  // 운영자가 1기 관리자 명단과 대조해 확인한 표기입니다.
  return name === '오월(이서진)' ? '이서진' : name;
}

export async function syncMemberProgress({ now, state, save, db, query, notion }) {
  const last = await state(checkpoint);
  if (last && now - last.at < interval) return;

  const [members, invitations] = await Promise.all([
    query(MEMBERS),
    db('rpc/first_cohort_member_progress', 'POST', {})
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
