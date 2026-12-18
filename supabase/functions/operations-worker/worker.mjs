import { TASKS, LEDGER, MEMBERS, SITE, isDailyRecipient, isFormCheck, webJoined, koreanDay, when, text, title, readText, stepDone, plan, payment, emailBody, statusLabel, interviewResultReminder, interviewStages } from './domain.mjs';
import { checkServiceHealth } from './health.mjs';
import { emailHtml } from './email-html.mjs';
import { loadMessageTemplates, stageMessages, bookingMessages } from './message-templates.mjs';
import { runCohortOperations } from './cohort-operations.mjs';
import { syncConfirmedMembers, syncMemberProgress } from './member-progress.mjs';
import { taskField } from './domain.mjs';
import { dailySummary, notionAgenda } from './notion-agenda.mjs';
import { interviewDocumentChange, interviewDocumentId } from './interview-document.mjs';

function interviewCheckNotice(name, start, url) {
  return [name + ' · 인터뷰 전날 확인', start && '예약 일시 · ' + when(start), '예약 일정을 확인하고 노션의 ‘전날 확인’에 체크하세요.', url].filter(Boolean).join('\n');
}

export function createWorker(env, fetcher = fetch) {
  let deadline;
  let templates;
  const checkTime = () => { if (Date.now() > deadline) throw new Error('실행 시간 한도'); };
  async function request(url, options = {}) {
    checkTime();
    let response = await fetcher(url, { ...options, signal: AbortSignal.timeout(12000) });
    if (response.status === 429 && url.startsWith('https://api.notion.com/') && (!options.method || options.method === 'GET' || url.endsWith('/query'))) {
      const delay = Math.max(1, Number(response.headers.get('Retry-After')) || 1) * 1000;
      if (Date.now() + delay + 12000 < deadline) {
        await new Promise(resolve => setTimeout(resolve, delay));
        response = await fetcher(url, { ...options, signal: AbortSignal.timeout(12000) });
      }
    }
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
  let googleToken, interviewToken;
  async function googleHeaders() {
    if (!googleToken) {
      const token = await request('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.OPS_GOOGLE_CLIENT_ID, client_secret: env.OPS_GOOGLE_CLIENT_SECRET, refresh_token: env.OPS_GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token' }).toString() });
      const primary = await request('https://www.googleapis.com/calendar/v3/calendars/primary', { headers: { Authorization: `Bearer ${token.access_token}` } });
      if (primary.id !== 'readmebook.kr@gmail.com') throw new Error('Google 계정 불일치');
      googleToken = token.access_token;
    }
    return { Authorization: `Bearer ${googleToken}`, 'Content-Type': 'application/json' };
  }
  async function calendar(path, method = 'GET', body) {
    return request(`https://www.googleapis.com/calendar/v3/calendars/primary/${path}`, { method, headers: await googleHeaders(), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }
  async function syncInterviewDocument(booking) {
    const key = 'interview-document:' + booking.id;
    const previous = await state(key);
    if (previous?.version === booking.updated_at && previous.status === booking.status) return previous.notice;
    const url = 'https://docs.googleapis.com/v1/documents/' + interviewDocumentId;
    if (!interviewToken) {
      if (!env.OPS_INTERVIEW_GOOGLE_REFRESH_TOKEN) throw new Error('인터뷰 문서 한 개 편집 연결 필요');
      const token = await request('https://oauth2.googleapis.com/token', { method: 'POST',
        body: new URLSearchParams({ client_id: env.OPS_GOOGLE_CLIENT_ID, client_secret: env.OPS_GOOGLE_CLIENT_SECRET, refresh_token: env.OPS_INTERVIEW_GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token' }) });
      if (token.scope !== 'https://www.googleapis.com/auth/drive.file') throw new Error('인터뷰 파일별 편집 권한 확인 필요');
      interviewToken = token.access_token;
    }
    const headers = { Authorization: 'Bearer ' + interviewToken, 'Content-Type': 'application/json' };
    const document = await request(url, { headers });
    const { requests, label } = interviewDocumentChange(document, booking);
    if (requests.length) await request(url + ':batchUpdate', { method: 'POST', headers,
      body: JSON.stringify({ writeControl: { requiredRevisionId: document.revisionId }, requests }) });
    const notice = '인터뷰 진행 문서에 ' + label + ' 기록을 ' + (previous?.status === 'booked' ? '반영했어요.' : '추가했어요.') + '\nhttps://docs.google.com/document/d/' + interviewDocumentId + '/edit';
    await save(key, { version: booking.updated_at, status: booking.status, notice });
    return notice;
  }
  async function meet(booking, previous) {
    if (!env.OPS_GOOGLE_REFRESH_TOKEN) return '';
    const key = `calendar:${booking.id}`;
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
  function calendarFailure(error) {
    // 응답 원문이나 토큰이 섞인 예외 메시지를 메일과 처리 기록에 남기지 않습니다.
    const message = error?.message;
    if (message === 'Google 계정 불일치' || message === '실행 시간 한도') return message;
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return '응답 시간 초과';
    const http = /^(\S+) HTTP (\d{3})$/.exec(message);
    if (!http) return error?.name === 'TypeError' ? '네트워크 요청 실패' : '원인 미확인';
    const service = http[1] === 'oauth2.googleapis.com' ? 'Google 인증' :
      http[1] === 'www.googleapis.com' ? 'Google 캘린더' : '동기화 기록 저장';
    return `${service} 요청 실패 (HTTP ${http[2]})`;
  }
  async function syncBooking(booking, now) {
    const previous = await state('calendar:' + booking.id);
    if (booking.status === 'cancelled' && previous?.status === 'cancelled') {
      // 문서 취소 기록은 노션 정리까지 성공한 뒤에만 저장됩니다.
      const doc = await state('interview-document:' + booking.id);
      if (doc?.status === 'cancelled' && doc.version === booking.updated_at) return;
    }
    const existing = await query(TASKS, { property: '예약 ID', rich_text: { equals: booking.id } });
    if (existing.length > 1) throw new Error('예약별 노션 행 중복 확인 필요');
    let meetUrl = '';
    try { meetUrl = await meet(booking, previous); } catch (error) {
      const reason = calendarFailure(error);
      const cancelled = booking.status === 'cancelled';
      const action = cancelled ? '취소' : previous ? '변경·확인' : '생성';
      const result = `대상자 · ${booking.name}\n예약 일시 · ${when(booking.interview_slots.starts_at)} (한국 시간)\n처리 단계 · 일정 ${action}\n오류 원인 · ${reason}`;
      await save('calendar-error:'+booking.id, { status: '확인 필요', reason, action, at: new Date().toISOString() });
      await send('calendar-error:'+booking.id+':'+koreanDay(now), '[READ ME] 인터뷰 일정 동기화 확인 필요',
        emailBody(cancelled ? 'Google 캘린더에 취소한 일정이 남아 있는지 확인하세요.' : 'Google 캘린더의 예약 시각과 Meet 링크를 확인하세요.',
          '해당 없음(운영 점검)', '예약과 캘린더 상태가 일치하면 추가 안내는 필요 없습니다.',
          '해당 없음(운영 점검)', SITE+'/admin/interviews', result));
    }
    if (booking.status === 'cancelled') {
      if (existing[0]) await notion('pages/'+existing[0].id, 'PATCH', { in_trash: true });
      await syncInterviewDocument(booking);
      return;
    }
    const steps = plan(booking, now, meetUrl, templates);
    if (!steps.length) return;
    const rowKey = 'booking:'+booking.id;
    const start = Date.parse(booking.interview_slots.starts_at);
    const localStart = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'medium' }).format(start).replace(' ', 'T');
    const interviewDate = { date: { start: localStart, time_zone: 'Asia/Seoul' } };
    const page = existing[0] || await ensurePage(TASKS, '중복 방지 키', rowKey, {
      '참여자 이름': title(booking.name), '대상자': text(booking.name), '구분': { select: { name: '참여자' } },
      '인터뷰 날짜': interviewDate,
      '상태': { status: { name: '할 일' } }, '예약 ID': text(booking.id), 'Meet 링크': { url: meetUrl || null }
    });
    const version = await state('notion-version:'+booking.id);
    const savedStart = page.properties['인터뷰 날짜']?.date?.start;
    if (existing[0] && (!version?.seoulDate || (savedStart !== localStart && Date.parse(savedStart) !== start))) {
      await notion('pages/'+page.id, 'PATCH', { properties: { '인터뷰 날짜': interviewDate } });
    }
    if (version && version.updatedAt !== booking.updated_at) {
      const reset = { [taskField(page.properties, '예약 안내')]: { checkbox: false }, '전날 확인': { checkbox: false }, [taskField(page.properties, '30분 전 안내')]: { checkbox: false }, '상태': { status: { name: '할 일' } } };
      await notion('pages/'+page.id, 'PATCH', { properties: reset }); Object.assign(page.properties, reset);
    }
    if (!version?.seoulDate || version.updatedAt !== booking.updated_at) await save('notion-version:'+booking.id, { updatedAt: booking.updated_at, seoulDate: true });
    const current = steps.find(step => !stepDone(page, step.stage));
    if (current) {
      const properties = { '단계': { select: { name: current.stage } }, '기한': { date: { start: new Date(current.stage === '30분 전 안내' ? current.due + 1800000 : current.due).toISOString() } }, '메시지 초안': text(current.draft), '다음 행동': text(current.next), '다음 메시지 초안': text(current.nextDraft), 'Meet 링크': { url: meetUrl || null } };
      if (page.properties['단계']?.select?.name !== current.stage || readText(page.properties['메시지 초안']) !== current.draft || readText(page.properties['다음 메시지 초안']) !== current.nextDraft || page.properties['Meet 링크']?.url !== (meetUrl || null)) await notion('pages/'+page.id, 'PATCH', { properties });
    }
    let documentNotice, documentError;
    try { documentNotice = await syncInterviewDocument(booking); }
    catch (error) { documentError = error; }
    for (const step of steps) {
      if (!step.actionable) continue;
      const latestBooking = (await db('interview_applications?id=eq.'+booking.id+'&select=status,updated_at'))[0];
      const latestPage = await notion('pages/'+page.id);
      if (!latestBooking || latestBooking.status !== 'booked' || latestBooking.updated_at !== booking.updated_at || stepDone(latestPage, step.stage)) continue;
      const body = step.stage === '전날 확인'
        ? interviewCheckNotice(booking.name, booking.interview_slots.starts_at, page.url)
        : emailBody(step.action+'\n처리한 뒤 노션에서 해당 단계에 완료 체크하세요.\n참여자에게 문자가 자동 발송되지는 않습니다.', step.draft, step.next, step.nextDraft, page.url, '대상: '+booking.name+' · '+step.stage+'\n인터뷰: '+when(booking.interview_slots.starts_at)+'\n노션 체크표와 최신 예약 상태를 확인했습니다.\n'+(meetUrl ? 'Meet 링크 준비됨: '+meetUrl : 'Meet 링크: 연결·생성 확인 필요'));
      const result = step.stage === '예약 안내' ? body.replace('노션 체크표와 최신 예약 상태를 확인했습니다.', '노션 체크표와 최신 예약 상태를 확인했습니다.\n' + (documentNotice || '인터뷰 진행 문서 반영 대기 · 다음 실행에서 다시 확인합니다.')) : body;
      await send(step.key, '[READ ME] '+booking.name+' · '+step.stage, result);
      if (!await state('alert-mark:'+step.key)) {
        await notion('pages/'+page.id, 'PATCH', { properties: { '마지막 알림': { date: { start: new Date().toISOString() } } } });
        await save('alert-mark:'+step.key, { completed: true });
      }
    }
    if (documentError) throw new Error('인터뷰 진행 문서: ' + documentError.message);
  }
  async function ledger() {
    const notes = [];
    for (const member of await query(MEMBERS, { property: '회비 납부', select: { equals: '납부' } })) {
      const value = payment(member);
      let row;
      if (value.issues) {
        const found = await query(LEDGER, { property: '입금 기록 키', rich_text: { equals: value.key } });
        const p = found.length === 1 && found[0].properties;
        const amount = p?.['금액']?.number;
        if (p?.['회원']?.relation?.length !== 1 || p['회원'].relation[0].id !== member.id ||
            p['기수']?.number !== 1 || p['구분']?.select?.name !== '수입' || p['확인 상태']?.select?.name !== '확인 완료' ||
            !Number.isSafeInteger(amount) || amount <= 0 || !Number.isFinite(Date.parse(p['거래일']?.date?.start))) {
          notes.push(found.length ? `${value.name} · 가계부 수입과 회원 연결 확인 필요` : `${value.name} · 회원 명단에서 ${value.issues.join(', ')}`);
          continue;
        }
        row = found[0];
      }
      row ??= await ensurePage(LEDGER, '입금 기록 키', value.key, { '내역': title(`1기 회비 · ${value.name}`), '거래일': { date: { start: value.date } }, '구분': { select: { name: '수입' } }, '금액': { number: value.amount }, '입금자명': text(value.payer), '기수': { number: 1 }, '회원': { relation: [{ id: member.id }] }, '잔액 요약': { relation: [{ id: '428af476-cad5-817c-8180-efcddbfed368' }] }, '확인 상태': { select: { name: '확인 완료' } }, '근거 링크': { url: member.url } });
      const differences = [];
      if (value.amount != null && row.properties['금액']?.number !== value.amount) differences.push('금액');
      if (value.payer && readText(row.properties['입금자명']).trim() !== value.payer) differences.push('입금자명');
      const transactionDate = row.properties['거래일']?.date?.start;
      if (value.date && (!transactionDate || koreanDay(transactionDate) !== koreanDay(value.date))) differences.push('입금일');
      if (differences.length) notes.push(`${value.name} · 회원 명단과 기존 가계부의 ${differences.join('·')} 대조 필요`);
    }
    return notes;
  }
  return async function run({ now = Date.now(), dryRun = true, dailyReport = false } = {}) {
    deadline = Date.now() + 100000;
    googleToken = undefined;
    interviewToken = undefined;
    const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'OPS_NOTION_TOKEN', 'OPS_RESEND_API_KEY', 'OPS_MAIL_FROM', 'OPS_MAIL_TO', 'OPS_START_AT'];
    const missing = required.filter(key => !env[key]);
    if (missing.length) return { status: 'configuration_required', missing };
    if (!Number.isFinite(Date.parse(env.OPS_START_AT))) throw new Error('시작일 설정 오류');
    const bookings = [];
    for (let offset = 0; ; offset += 100) {
      const rows = await db(`interview_applications?select=id,name,status,updated_at,management_token,interview_slots!inner(starts_at)&updated_at=gte.${encodeURIComponent(env.OPS_START_AT)}&order=id&limit=100&offset=${offset}`);
      bookings.push(...rows); if (rows.length < 100) break;
    }
    const day = koreanDay(now);
    if (dailyReport && dryRun) {
      let meetings;
      await runCohortOperations({ now, dryRun, query, db, state, templates: await loadMessageTemplates(env, fetcher), checkTime,
        dailyAgenda: (_, members, sections) => { meetings = sections; } });
      const { text, dated, undated } = await notionAgenda({ day, notion, query, bookings, meetings });
      return { status: 'preview', text, dated, undated };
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
      const afterNine = dailyReport || now >= Date.parse(`${day}T09:00:00+09:00`);
      const dailyState = afterNine && await state(`daily:${day}`);
      const dailyDue = afterNine && (!dailyState || (dailyReport && !dailyState.groupedNotices));
      let agenda, meetings;
      let admissionMembers = [];
      try {
        await syncConfirmedMembers({ db, query, notion, state, save });
      } catch (error) { errors.push(`확정 회원 추가: ${error.message}`); }
      try {
        await syncMemberProgress({ now, state, save, db, query, notion });
      } catch (error) { errors.push(`회원 진행 체크: ${error.message}`); }
      try {
        cohort = await runCohortOperations({ now, dryRun, query, db, ensurePage, notion, state, save, send, templates, checkTime, dailySent: dailyState?.status === 'accepted',
          dailyAgenda: dailyDue || dailyState?.agendaPending ? (value, members, sections) => { agenda = value; meetings = sections; admissionMembers = members; } : undefined });
        if (cohort.agendaError) errors.push('모임 일정 확인: ' + cohort.agendaError);
      } catch (error) { errors.push(`기수 운영 체크: ${error.message}`); }
      if (dailyDue) {
        const health = await checkServiceHealth({ site: SITE, api: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY });
        await save(`health:${day}`, health);
        const paymentNotes = await ledger();
        const openPages = await query(TASKS, { and: [{ property: '상태', status: { does_not_equal: '완료' } }, { property: '상태', status: { does_not_equal: '취소' } }] });
        const pages = openPages.filter(p => isDailyRecipient(readText(p.properties['참여자 이름'])) && isDailyRecipient(readText(p.properties['대상자'])));
        const results = new Map();
        for (const p of pages) {
          const reminder = interviewResultReminder(p, bookings.find(b => b.id === readText(p.properties['예약 ID'])), now, templates);
          if (reminder) results.set(p.id, reminder);
        }
        const due = pages.filter(p => {
          const props = p.properties;
          const stage = props['단계']?.select?.name || readText(props['기존 할 일']);
          if (interviewStages.has(stage) && (results.has(p.id) || props[taskField(props, '결과 안내')]?.checkbox)) return false;
          if (stage === '결과 안내' && props['인터뷰 날짜']?.date?.start) return false;
          const linked = admissionMembers.find(m => props['회원']?.relation?.some(ref => ref.id === m.id));
          if (isFormCheck(stage) && webJoined(linked?.properties)) return false;
          if (linked?.properties['신청서 제출 기한']?.date && readText(props['기존 할 일']) === '1기 가입 신청서 제출 여부 확인') return false;
          return !stepDone(p, stage) && props['기한']?.date?.start && Date.parse(props['기한'].date.start) <= now;
        });
        const chunks = due.map(p => {
          const stage = p.properties['단계']?.select?.name || readText(p.properties['기존 할 일']);
          const booking = bookings.find(b => b.id === readText(p.properties['예약 ID']));
          if (stage === '전날 확인') return interviewCheckNotice(readText(p.properties['참여자 이름']), booking?.interview_slots.starts_at || p.properties['인터뷰 날짜']?.date?.start, p.url);
          const meetUrl = p.properties['Meet 링크']?.url || '';
          const planned = booking && plan(booking, now, meetUrl, templates).find(step => step.stage === stage);
          const messages = planned || stageMessages(templates, stage, booking ? bookingMessages(templates, { ...booking, meetUrl }, SITE, now).values : { '이름': readText(p.properties['참여자 이름']), '홈페이지 주소': SITE });
          // 체크표에 저장된 과거 문구 대신 이번 실행에서 읽은 원문으로 다시 만듭니다.
          return emailBody('현재 단계의 실제 처리 여부를 확인하세요. 미처리라면 아래 초안을 확인한 뒤 처리하고 노션에 완료 체크하세요.', messages.draft, planned?.next || readText(p.properties['다음 행동']) || '완료 여부 확인', messages.nextDraft, p.url, '대상: '+readText(p.properties['참여자 이름'])+' · '+stage+'\n기한이 지났고 노션에 완료 표시가 없는 업무입니다.\n완료 표시가 없다는 이유만으로 실제 미발송을 단정하지는 않습니다.');
        });
        const browser = await state('monitor:latest');
        let report;
        const detailed = new Set([...due.map(p => p.id), ...Array.from(results.keys(), id => id + ':result')]);
        try { report = await notionAgenda({ day, notion, query, bookings, meetings, detailed }); }
        catch (error) {
          if (dailyReport) throw error;
          errors.push('노션 미완료 업무 조회 지연 · ' + error.message);
        }
        const unavailable = '모임 업무를 불러오지 못했습니다. 조회가 복구되면 오늘 목록을 별도로 보내드립니다.';
        const summary = report || { tasks: [...(meetings?.tasks || []), '노션 미완료 업무는 복구 후 별도 메일로 보내드립니다.'], drafts: meetings?.drafts || [], future: [] };
        if (!agenda) summary.tasks.push(unavailable);
        if (paymentNotes.length) summary.tasks.push('□ 납부 내역 확인\n' + paymentNotes.join('\n') + '\nhttps://www.notion.so/c368c6b5ed514ad79f684f086ed2ee9b');
        if (health.status !== 'passed') summary.tasks.push('□ 서비스 점검\n' + health.checks.filter(c => c.status !== 'passed').map(c => c.name + ' · ' + statusLabel(c.status)).join('\n') + '\n' + SITE + '/admin/interviews');
        if (!browser || !['passed', 'skipped_recent_success'].includes(browser.status)) summary.tasks.push('□ 브라우저 점검 확인 · ' + (browser ? statusLabel(browser.status) + ' (' + when(browser.checkedAt) + ')' : '실행 기록 없음'));
        if (errors.length) summary.tasks.push('자동화 확인 필요 · ' + errors.join(', '));
        chunks.unshift(...results.values());
        const key = (dailyState ? 'daily-grouped:' : 'daily:') + day;
        const pending = await state('mail:' + key);
        const body = pending?.payload?.text ?? dailySummary(day, summary, chunks);
        await send(key, `[READ ME] ${day} 운영 할 일`, body);
        await save(`daily:${day}`, { status: 'accepted', tasks: due.length, agendaPending: body.includes(unavailable), notionWindow: Boolean(report), groupedNotices: true, retryNotionAt: report ? null : now + 600000, dated: report?.dated, undated: report?.undated });
      } else if (dailyState?.agendaPending && agenda) {
        const key = 'daily-agenda:' + day;
        const prior = await state('mail:' + key);
        await send(key, `[READ ME] ${day} 모임별 할 일`, prior?.payload?.text ?? agenda);
        await save('daily:' + day, { ...dailyState, agendaPending: false });
      } else if (dailyState?.retryNotionAt && now >= dailyState.retryNotionAt) {
        await save('daily:' + day, { ...dailyState, retryNotionAt: now + 600000 });
        const report = await notionAgenda({ day, notion, query, bookings });
        const key = 'daily-notion:' + day;
        const prior = await state('mail:' + key);
        await send(key, `[READ ME] ${day} 노션 미완료 업무`, prior?.payload?.text ?? report.text);
        await save('daily:' + day, { ...dailyState, retryNotionAt: null, notionWindow: true, groupedNotices: true, dated: report.dated, undated: report.undated });
      }
      await save('worker:last', { at: new Date().toISOString(), status: errors.length ? 'partial' : 'passed', errors, cohort });
      return { status: errors.length ? 'partial' : 'passed', errors, cohort };
    } finally {
      await db(`operations_worker_lock?owner=eq.${workerId}`, 'DELETE');
    }
  };
}
