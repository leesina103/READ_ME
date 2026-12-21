import { SITE, koreanDay, readText, webJoined, when } from './domain.mjs';

const admin = SITE + '/admin/applications';
const memberName = value => value?.trim().normalize('NFC').replace(/^오월\(이서진\)$/, '이서진');
const deadline = field => field?.date?.start ? koreanDay(field.date.start) : null;

export function admissionReminders(members, applications, webGroups, now, label, memberGroups) {
  const today = koreanDay(now);
  const notices = new Map();
  const unmatched = [];
  for (const member of members) {
    const p = member.properties;
    const name = memberName(readText(p['이름']));
    const paid = p['회비 납부']?.select?.name;
    const role = p['역할']?.select?.name;
    if (role && role !== '회원' || ['환불', '해당 없음'].includes(paid) || p['참여 상태']?.select?.name === '불참') continue;
    const matches = applications.filter(a => memberName(a.name) === name);
    const chosen = webGroups.find(g => g.id === matches[0]?.group_id)?.name || '신청서에 선택한 모임';
    const duplicate = members.filter(m => memberName(readText(m.properties['이름'])) === name).length > 1;
    const checked = field => p[field]?.checkbox === true;
    const paymentDue = deadline(p['입금 기한']);
    const formDue = deadline(p['신청서 제출 기한']);
    let action, waiting = false;
    if (webJoined(p) && !matches.some(a => a.status === 'pending')) continue;
    if (duplicate || matches.length > 1) action = '동명이인 또는 복수 신청 기록 · 관리자에서 신청자와 회원 명단을 대조하세요. ' + admin;
    else if (matches[0]?.status === 'rejected') continue;
    else if (paid === '미납' && paymentDue) {
      const reminder = koreanDay(Date.parse(paymentDue + 'T12:00:00+09:00') - 86400000);
      waiting = today < reminder;
      const raw = p['입금 기한'].date.start;
      const dueAt = Date.parse(raw.includes('T') ? raw : paymentDue + 'T23:59:00+09:00');
      action = '입금 기한 ' + when(dueAt) + (waiting ? ' · ' + reminder + ' 입금 여부 확인 예정' : ' · 실제 입금 내역을 대조하고 미입금인 경우에만 안내하세요. 마감 전 알림 예정 ' + when(dueAt - 86400000));
    } else if (matches[0]?.status === 'pending') {
      action = '신청서 접수 · ' + chosen + ' · ' + (paid === '납부' ? '정원을 확인한 뒤 승인하세요.' : '승인 전에 입금 여부를 확인하세요.') + ' ' + admin;
    } else if (matches[0]?.status === 'approved') {
      if (!checked('웹 가입 링크 발송 (6번)')) action = '승인 완료 · ' + chosen + ' · ' + (paid === '납부' ? '모임 연결을 확인하고 신규 회원에게 웹 가입 방법을, 재참여 회원에게 로그인 방법을 안내하세요.' : '회원가입을 안내하기 전에 입금 여부를 확인하세요.') + ' ' + admin;
    } else if (paid === '납부' && !checked('웹 가입 링크 발송 (6번)')) {
      if (!checked('가입 신청서 링크 발송 (4-2번)')) action = '입금 확인 · 가입 신청서를 보내고 안내한 제출 기한을 명단에 적으세요.';
      else if (!formDue) action = '신청서 대기 · 보낸 문자에서 제출 기한을 확인해 명단에 적으세요.';
      else {
        waiting = formDue > today;
        action = '신청서 제출 대기 · ' + formDue + (waiting ? ' 확인 예정' : formDue === today ? ' 제출 기한 당일 · 접수 내역을 확인하고 아직 없으면 오늘 중 다시 확인하세요.' : ' 기한 경과 · 미제출이면 참여 의사를 확인하세요.') + ' ' + admin;
      }
    }
    if (action) notices.set(member.id, { action, waiting });
  }
  for (const application of applications) {
    const name = memberName(application.name);
    if (!['pending', 'approved'].includes(application.status) || members.some(m => memberName(readText(m.properties['이름'])) === name)) continue;
    // 닉네임은 첫 모임 일시와 가입·납부까지 확인된 경우에만 보조 근거로 쓴다.
    if (application.status === 'approved' && name && application.group_id) {
      const matches = members.filter(m => memberName(readText(m.properties['닉네임'])) === name);
      const p = matches[0]?.properties;
      if (matches.length === 1 && memberGroups.get(matches[0].id) === application.group_id && webJoined(p) &&
        p['참여 상태']?.select?.name === '확정' && p['회비 납부']?.select?.name === '납부' &&
        applications.filter(a => memberName(a.name) === name).length === 1) continue;
    }
    unmatched.push(application.name + (application.status === 'approved' ? ' · 승인 완료 · ' : ' · 신청서 접수 · ') + label + ' 회원 명단 및 입금 내역과 대조하세요. ' + admin);
  }
  return { notices, unmatched };
}
