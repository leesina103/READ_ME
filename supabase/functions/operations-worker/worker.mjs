import { TASKS, LEDGER, MEMBERS, SITE, koreanDay, when, text, title, readText, done, stepDone, plan, payment, emailBody, statusLabel, interviewResultReminder, interviewStages } from './domain.mjs';
import { checkServiceHealth } from './health.mjs';
import { emailHtml } from './email-html.mjs';
import { loadMessageTemplates, stageMessages, bookingMessages, needsConfirmation } from './message-templates.mjs';
import { runCohortOperations } from './cohort-operations.mjs';
import { syncMemberProgress } from './member-progress.mjs';

export function createWorker(env, fetcher = fetch) {
  let deadline;
  let templates;
  const checkTime = () => { if (Date.now() > deadline) throw new Error('실행 시간 한도'); };
  async function request(url, options = {}) {
    checkTime();
    const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`${new URL(url).hostname} HTTP ${response.status}`);
    return response.status === 204 ? null : response.json();
  }
  const db = (path, method = 'GET', body) => request(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method, headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' }, ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const state = async key => (await db(`operations_state?key=eq.${encodeURIComponent(key)}&select=value`))[0]?.value;
  const save = (key, value) => db('operations_state', 'POST', { key, value, updated_at: new Date().toISOString() });
  const notion = (path, method = 'GET', body) => request(`https://api.notion.com/v1/${path}`, {
    method, headers: { Authorization: `Bearer ${env.OPS_NOTION_TOKEN}`, 'Notion-Version': '2025-09-03', 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  async function query(source, filter) {
    const rows = []; let cursor;
    do {
      const page = await notion(`data_sources/${source}/query`, 'POST', { page_size: 100, ...(filter ? { filter } : {}), ...(cursor ? { start_cursor: cursor } : {}) });
      rows.push(...page.results); cursor = page.has_more ? page.next_cursor : null;
    } while (cursor);
    return rows;
  }
  async function ensurePage(source, keyProperty, key, properties) {
    const found = await query(source, { property: keyProperty, rich_text: { equals: key } });
    if (found.length > 1) throw new Error('노션 중복 항목 확인 필요');
    if (found.length) return found[0];
    // 생성 응답을 잃은 경우 재생성하지 않습니다. 다음 실행에서 조회로 복구합니다.
    if (await state(`notion-create:${key}`)) throw new Error('노션 생성 결과 확인 필요');
    await save(`notion-create:${key}`, { status: 'pending' });
    const page = await notion('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: source }, properties: { ...properties, [keyProperty]: text(key) } });
    await save(`notion-create:${key}`, { status: 'created', pageId: page.id });
    return page;
  }
  async function send(key, subject, body) {
    const prior = await state(`mail:${key}`);
    if (prior?.status === 'accepted') return;
    // 접수 여부가 불확실한 예전 본문을 새 원문으로 바꿔 재전송하지 않습니다.
    if (prior?.payload && prior.payload.text !== body) throw new Error('기존 메일 접수 여부와 변경된 문서 원문 확인 필요');
    // Resend의 24시간 중복 방지 기간이 지난 불확실한 발송은 자동 재시도하지 않습니다.
    if (prior && Date.now() - Date.parse(prior.startedAt) > 23 * 3600000) throw new Error('메일 접수 이력 확인 필요');
    const payload = prior?.payload || { from: env.OPS_MAIL_FROM, to: [env.OPS_MAIL_TO], subject, text: body, html: emailHtml(body) };
    if (!prior) await save(`mail:${key}`, { status: 'pending', startedAt: new Date().toISOString(), payload });
    const idempotency = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))), x => x.toString(16).padStart(2, '0')).join('');
    const result = await request('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.OPS_RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `readme-ops-${idempotency}` }, body: JSON.stringify(payload) });
    await save(`mail:${key}`, { status: 'accepted', id: result.id, acceptedAt: new Date().toISOString() });
  }
  let googleToken;
  async function calendar(path, method = 'GET', body) {
    if (!googleToken) {
      const token = await request('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.OPS_GOOGLE_CLIENT_ID, client_secret: env.OPS_GOOGLE_CLIENT_SECRET, refresh_token: env.OPS_GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token' }).toString() });
      googleToken = token.access_token;
      const primary = await request('https://www.googleapis.com/calendar/v3/calendars/primary', { headers: { Authorization: `Bearer ${googleToken}` } });
      if (primary.id !== 'readmebook.kr@gmail.com') throw new Error('Google 계정 불일치');
    }
    return request(`https://www.googleapis.com/calendar/v3/calendars/primary/${path}`, { method, headers: { Authorization: `Bearer ${googleToken}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }
  async function meet(booking) {
    if (!env.OPS_GOOGLE_REFRESH_TOKEN) return '';
    const key = `calendar:${booking.id}`;
    const previous = await state(key);
    const eventId = `readme${booking.id.replaceAll('-', '')}`;
    if (booking.status === 'cancelled') {
      if (previous?.status !== 'cancelled') {
        try { await calendar(`events/${eventId}?sendUpdates=none`, 'PATCH', { status: 'cancelled' }); }
        catch (e) { if (!/HTTP (404|410)$/.test(e.message)) throw e; }
        await save(key, { eventId, status: 'cancelled' });
      }
      return '';
    }
    const fields = { summary: `READ ME 인터뷰 · ${booking.name}`, start: { dateTime: booking.interview_slots.starts_at, timeZone: 'Asia/Seoul' }, end: { dateTime: new Date(Date.parse(booking.interview_slots.starts_at) + 1800000).toISOString(), timeZone: 'Asia/Seoul' } };
    let event;
    if (previous?.version === booking.updated_at && previous.url) return previous.url;
    if (!previous) {
      // 결정적인 이벤트 ID로 응답 유실 후에도 같은 일정만 조회합니다.
      const existing = await calendar(`events?iCalUID=${encodeURIComponent(`${eventId}@google.com`)}`);
      event = existing.items?.find(x => x.id === eventId);
      if (!event) {
        try { event = await calendar('events?conferenceDataVersion=1&sendUpdates=none', 'POST', { id: eventId, ...fields, conferenceData: { createRequest: { requestId: eventId, conferenceSolutionKey: { type: 'hangoutsMeet' } } } }); }
        catch (error) {
          if (!error.message.endsWith('409')) throw error;
          event = await calendar(`events/${eventId}`);
        }
      }
      // 이전 응답을 복구했더라도 현재 예약 시각으로 맞춥니다.
      if (event.start?.dateTime && Date.parse(event.start.dateTime) !== Date.parse(fields.start.dateTime)) event = await calendar(`events/${eventId}?conferenceDataVersion=1&sendUpdates=none`, 'PATCH', fields);
    } else if (previous.version !== booking.updated_at) {
      event = await calendar(`events/${eventId}?conferenceDataVersion=1&sendUpdates=none`, 'PATCH', fields);
    } else event = await calendar(`events/${eventId}`);
    const url = event.hangoutLink || event.conferenceData?.entryPoints?.find(x => x.entryPointType === 'video')?.uri || '';
    await save(key, { eventId, version: booking.updated_at, url, status: 'active' });
    return url;
  }
  async function syncBooking(booking, now) {
    const existing = await query(TASKS, { property: '예약 ID', rich_text: { equals: booking.id } });
    if (existing.length > 1) throw new Error('예약별 노션 행 중복 확인 필요');
    let meetUrl = '';
    try { meetUrl = await meet(booking); } catch {
      await save('calendar-error:'+booking.id, { status: '확인 필요', at: new Date().toISOString() });
      await send('calendar-error:'+booking.id+':'+koreanDay(now), '[READ ME] 인터뷰 일정 동기화 확인 필요', emailBody('Google 연결 상태를 확인하고, 실제 캘린더 일정과 예약 시간을 대조하세요.', '해당 없음(운영 점검)', '일정을 확인한 뒤 필요한 경우 참여자에게 다시 안내하세요.', needsConfirmation('일정·Meet 링크 동기화 상태 확인 후 기준 문서의 해당 단계를 사용하세요.'), SITE+'/admin/interviews', 'Google 일정·Meet 동기화 중 오류가 발생했습니다.\n일정 생성·변경·취소의 완료 여부는 확인이 필요합니다.'));
    }
    if (booking.status === 'cancelled') {
      if (existing[0] && !done(existing[0])) await notion('pages/'+existing[0].id, 'PATCH', { properties: { '상태': { status: { name: '취소' } } } });
      return;
    }
    const steps = plan(booking, now, meetUrl, templates);
    if (!steps.length) return;
    const rowKey = 'booking:'+booking.id;
    const interviewDate = { date: { start: booking.interview_slots.starts_at } };
    const page = existing[0] || await ensurePage(TASKS, '중복 방지 키', rowKey, {
      '참여자 이름': title(booking.name), '대상자': text(booking.name), '구분': { select: { name: '참여자' } },
      '인터뷰 날짜': interviewDate,
      '상태': { status: { name: '할 일' } }, '예약 ID': text(booking.id), 'Meet 링크': { url: meetUrl || null }
    });
    if (Date.parse(page.properties['인터뷰 날짜']?.date?.start) !== Date.parse(interviewDate.date.start)) {
      await notion('pages/'+page.id, 'PATCH', { properties: { '인터뷰 날짜': interviewDate } });
    }
    const version = await state('notion-version:'+booking.id);
    if (version && version.updatedAt !== booking.updated_at) {
      const reset = { '예약 안내': { checkbox: false }, '전날 확인': { checkbox: false }, '30분 전 안내': { checkbox: false }, '상태': { status: { name: '할 일' } } };
      await notion('pages/'+page.id, 'PATCH', { properties: reset }); Object.assign(page.properties, reset);
    }
    if (version?.updatedAt !== booking.updated_at) await save('notion-version:'+booking.id, { updatedAt: booking.updated_at });
    const current = steps.find(step => !stepDone(page, step.stage));
    if (current) {
      const properties = { '단계': { select: { name: current.stage } }, '기한': { date: { start: new Date(current.stage === '30분 전 안내' ? current.due + 1800000 : current.due).toISOString() } }, '메시지 초안': text(current.draft), '다음 행동': text(current.next), '다음 메시지 초안': text(current.nextDraft), 'Meet 링크': { url: meetUrl || null } };
      if (page.properties['단계']?.select?.name !== current.stage || readText(page.properties['메시지 초안']) !== current.draft || readText(page.properties['다음 메시지 초안']) !== current.nextDraft || page.properties['Meet 링크']?.url !== (meetUrl || null)) await notion('pages/'+page.id, 'PATCH', { properties });
    }
    for (const step of steps) {
      if (!step.actionable) continue;
      const latestBooking = (await db('interview_applications?id=eq.'+booking.id+'&select=status,updated_at'))[0];
      const latestPage = await notion('pages/'+page.id);
      if (!latestBooking || latestBooking.status !== 'booked' || latestBooking.updated_at !== booking.updated_at || stepDone(latestPage, step.stage)) continue;
      await send(step.key, '[READ ME] '+booking.name+' · '+step.stage, emailBody(step.action+'\n처리한 뒤 노션에서 해당 단계에 완료 체크하세요.\n참여자에게 문자가 자동 발송되지는 않습니다.', step.draft, step.next, step.nextDraft, page.url, '대상: '+booking.name+' · '+step.stage+'\n인터뷰: '+when(booking.interview_slots.starts_at)+'\n노션 체크표와 최신 예약 상태를 확인했습니다.\n'+(meetUrl ? 'Meet 링크 준비됨: '+meetUrl : 'Meet 링크: 연결·생성 확인 필요')));
      if (!await state('alert-mark:'+step.key)) {
        await notion('pages/'+page.id, 'PATCH', { properties: { '마지막 알림': { date: { start: new Date().toISOString() } } } });
        await save('alert-mark:'+step.key, { completed: true });
      }
    }
  }
  async function ledger() {
    const notes = [];
    for (const member of await query(MEMBERS, { property: '회비 납부', select: { equals: '납부' } })) {
      const value = payment(member);
      if (value.issues) {
        notes.push(`${readText(member.properties['이름'])} · 회원 명단에서 ${value.issues.join(', ')}`);
        continue;
      }
      const row = await ensurePage(LEDGER, '입금 기록 키', value.key, { '내역': title(`1기 회비 · ${value.name}`), '거래일': { date: { start: value.date } }, '구분': { select: { name: '수입' } }, '금액': { number: value.amount }, '입금자명': text(value.payer), '기수': { number: 1 }, '회원': { relation: [{ id: member.id }] }, '잔액 요약': { relation: [{ id: '428af476-cad5-817c-8180-efcddbfed368' }] }, '확인 상태': { select: { name: '확인 완료' } }, '근거 링크': { url: member.url } });
      const differences = [];
      if (row.properties['금액']?.number !== value.amount) differences.push('금액');
      if (readText(row.properties['입금자명']).trim() !== value.payer) differences.push('입금자명');
      const transactionDate = row.properties['거래일']?.date?.start;
      if (!transactionDate || koreanDay(transactionDate) !== koreanDay(value.date)) differences.push('입금일');
      if (differences.length) notes.push(`${value.name} · 회원 명단과 기존 가계부의 ${differences.join('·')} 대조 필요`);
    }
    return notes;
  }
  return async function run({ now = Date.now(), dryRun = true } = {}) {
    deadline = Date.now() + 100000;
    googleToken = undefined;
    const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'OPS_NOTION_TOKEN', 'OPS_RESEND_API_KEY', 'OPS_MAIL_FROM', 'OPS_MAIL_TO', 'OPS_START_AT'];
    const missing = required.filter(key => !env[key]);
    if (missing.length) return { status: 'configuration_required', missing };
    if (!Number.isFinite(Date.parse(env.OPS_START_AT))) throw new Error('시작일 설정 오류');
    const bookings = [];
    for (let offset = 0; ; offset += 100) {
      const rows = await db(`interview_applications?select=id,name,status,updated_at,management_token,interview_slots!inner(starts_at)&updated_at=gte.${encodeURIComponent(env.OPS_START_AT)}&order=id&limit=100&offset=${offset}`);
      bookings.push(...rows); if (rows.length < 100) break;
    }
    if (dryRun) {
      const pages = await query(TASKS, { property: '상태', status: { does_not_equal: '완료' } });
      const source = await loadMessageTemplates(env, fetcher);
      let agendaLines = 0;
      const cohort = await runCohortOperations({ now, dryRun, query, db, state, templates: source, checkTime, dailyAgenda: agenda => { agendaLines = agenda.split('\n').length; } });
      cohort.agendaLines = agendaLines;
      const interviewResults = pages.filter(p => interviewResultReminder(p, bookings.find(b => b.id === readText(p.properties['예약 ID'])), now, source)).length;
      return { status: 'dry_run', bookings: bookings.length, interviewResults, due: bookings.flatMap(b => plan(b, now)).filter(s => s.actionable).length, googleConfigured: Boolean(env.OPS_GOOGLE_REFRESH_TOKEN), messageTemplates: source.error ? { status: '확인 필요', reason: source.error } : { status: 'passed', revisionId: source.revisionId, count: Object.keys(source.templates).length }, cohort, writes: 0 };
    }
    const workerId = crypto.randomUUID();
    if (!await db('rpc/claim_operations_worker', 'POST', { worker: workerId })) return { status: 'busy' };
    const errors = [];
    try {
      templates = await loadMessageTemplates(env, fetcher);
      if (templates.error) errors.push(templates.error);
      for (const booking of bookings) {
        if (Date.parse(booking.interview_slots.starts_at) + 86400000 < now && booking.status !== 'cancelled') continue;
        try { await syncBooking(booking, now); } catch (e) { errors.push(e.message); }
        checkTime();
      }
      let cohort;
      const day = koreanDay(now);
      const afterNine = now >= Date.parse(`${day}T09:00:00+09:00`);
      const dailyState = afterNine && await state(`daily:${day}`);
      const dailyDue = afterNine && !dailyState;
      let agenda;
      let admissionMembers = [];
      try {
        await syncMemberProgress({ now, state, save, db, query, notion });
      } catch (error) { errors.push(`회원 진행 체크: ${error.message}`); }
      try {
        cohort = await runCohortOperations({ now, dryRun, query, db, ensurePage, notion, state, save, send, templates, checkTime, dailySent: dailyState?.status === 'accepted',
          dailyAgenda: dailyDue || dailyState?.agendaPending ? (value, members) => { agenda = value; admissionMembers = members; } : undefined });
        if (cohort.agendaError) errors.push('모임 일정 확인: ' + cohort.agendaError);
      } catch (error) { errors.push(`기수 운영 체크: ${error.message}`); }
      if (dailyDue) {
        const health = await checkServiceHealth({ site: SITE, api: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY });
        await save(`health:${day}`, health);
        const paymentNotes = await ledger();
        const pages = await query(TASKS, { and: [{ property: '상태', status: { does_not_equal: '완료' } }, { property: '상태', status: { does_not_equal: '취소' } }] });
        const results = new Map();
        for (const p of pages) {
          const reminder = interviewResultReminder(p, bookings.find(b => b.id === readText(p.properties['예약 ID'])), now, templates);
          if (reminder) results.set(p.id, reminder);
        }
        const due = pages.filter(p => {
          const props = p.properties;
          const stage = props['단계']?.select?.name || readText(props['기존 할 일']);
          if (interviewStages.has(stage) && (results.has(p.id) || props['결과 안내']?.checkbox)) return false;
          if (stage === '결과 안내' && props['인터뷰 날짜']?.date?.start) return false;
          const linked = admissionMembers.find(m => props['회원']?.relation?.some(ref => ref.id === m.id));
          if (linked?.properties['신청서 제출 기한']?.date && readText(props['기존 할 일']) === '1기 가입 신청서 제출 여부 확인') return false;
          return !stepDone(p, stage) && props['기한']?.date?.start && Date.parse(props['기한'].date.start) <= now;
        });
        const chunks = due.map(p => {
          const stage = p.properties['단계']?.select?.name || readText(p.properties['기존 할 일']);
          const booking = bookings.find(b => b.id === readText(p.properties['예약 ID']));
          const meetUrl = p.properties['Meet 링크']?.url || '';
          const planned = booking && plan(booking, now, meetUrl, templates).find(step => step.stage === stage);
          const messages = planned || stageMessages(templates, stage, booking ? bookingMessages(templates, { ...booking, meetUrl }, SITE, now).values : { '이름': readText(p.properties['참여자 이름']), '홈페이지 주소': SITE });
          // 체크표에 저장된 과거 문구 대신 이번 실행에서 읽은 원문으로 다시 만듭니다.
          return emailBody('현재 단계의 실제 처리 여부를 확인하세요. 미처리라면 아래 초안을 확인한 뒤 처리하고 노션에 완료 체크하세요.', messages.draft, planned?.next || readText(p.properties['다음 행동']) || '완료 여부 확인', messages.nextDraft, p.url, '대상: '+readText(p.properties['참여자 이름'])+' · '+stage+'\n기한이 지났고 노션에 완료 표시가 없는 업무입니다.\n완료 표시가 없다는 이유만으로 실제 미발송을 단정하지는 않습니다.');
        });
        const browser = await state('monitor:latest');
        const unavailable = '오늘 모임별로 할 일\n모임 업무를 불러오지 못했습니다. 조회가 복구되면 오늘 목록을 별도로 보내드립니다.';
        chunks.unshift(agenda || unavailable, ...results.values());
        chunks.push(emailBody(paymentNotes.length ? paymentNotes.join('\n') : '별도로 처리할 일이 없습니다.', '해당 없음(운영 점검)', paymentNotes.length ? '위에 표시된 항목만 확인해 주세요. 수정한 내용은 다음 오전 9시 대조에 반영됩니다.' : '가계부와 회원 명단이 일치합니다. 별도로 처리할 일이 없습니다.', '해당 없음(운영 점검)', 'https://www.notion.so/c368c6b5ed514ad79f684f086ed2ee9b', '1기 납부 자료와 가계부 대조를 마쳤습니다.\n정보가 갖춰진 납부 건은 중복 없이 장부에 반영합니다.\n은행 입금 내역을 자동 조회한 결과는 아닙니다.'));
        chunks.push(emailBody(health.status === 'passed' ? '서비스 점검 항목은 정상입니다. 지금 별도로 처리할 일은 없습니다.' : '아래 점검 결과에서 실패·대기 항목을 확인하고 해당 화면을 점검하세요.', '해당 없음(운영 점검)', '09:10 이후 별도로 오는 웹페이지 기능 점검 결과를 확인하세요.', '해당 없음(운영 점검)', `${SITE}/admin/interviews`, `서비스 점검: ${statusLabel(health.status)}\n${health.checks.map(c => `- ${c.name}: ${statusLabel(c.status)}`).join('\n')}\n브라우저 최근 기록: ${browser ? `${statusLabel(browser.status)} (${when(browser.checkedAt)})` : '실행 기록 없음'}\n기한이 지난 미완료 업무: ${due.length}건`));
        if (errors.length) chunks.push(`자동화 확인 필요: ${errors.join(', ')}`);
        const pending = await state('mail:daily:' + day);
        await send(`daily:${day}`, `[READ ME] ${day} 운영 할 일`, pending?.payload?.text ?? chunks.join('\n\n────────\n\n'));
        await save(`daily:${day}`, { status: 'accepted', tasks: due.length, agendaPending: (pending?.payload?.text ?? chunks[0]).startsWith(unavailable) });
      } else if (dailyState?.agendaPending && agenda) {
        const key = 'daily-agenda:' + day;
        const prior = await state('mail:' + key);
        await send(key, `[READ ME] ${day} 모임별 할 일`, prior?.payload?.text ?? agenda);
        await save('daily:' + day, { ...dailyState, agendaPending: false });
      }
      await save('worker:last', { at: new Date().toISOString(), status: errors.length ? 'partial' : 'passed', errors, cohort });
      return { status: errors.length ? 'partial' : 'passed', errors, cohort };
    } finally {
      await db(`operations_worker_lock?owner=eq.${workerId}`, 'DELETE');
    }
  };
}
