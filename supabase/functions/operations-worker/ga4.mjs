const property = 'properties/571883531';
const firstDay = '2026-12-29';

function channel(source, content) {
  const host = source.toLowerCase().replace(/^www\./, '');
  if (['chatgpt','chatgpt.com','chat.openai.com'].includes(host)) return 'AI · ChatGPT';
  if (['claude','claude.ai'].includes(host)) return 'AI · Claude';
  if (['gemini','gemini.google.com'].includes(host)) return 'AI · Gemini';
  if (['perplexity','perplexity.ai'].includes(host)) return 'AI · Perplexity';
  if (['copilot','copilot.microsoft.com'].includes(host)) return 'AI · Copilot';
  if (/^(instagram|(?:[a-z]+\.)*instagram\.com)$/.test(host)) {
    if (/^bio\d*$/.test(content)) return '인스타그램 프로필';
    if (/^story\d*$/.test(content)) return '인스타그램 스토리';
    return '인스타그램 기타';
  }
  if (/^(everytime|(?:[a-z]+\.)*everytime\.kr)$/.test(host)) return '에브리타임';
  return new Map([['naver','네이버'], ['kakao','카카오'], ['facebook','페이스북'],
    ['threads','스레드'], ['zelok','젤록'], ['google','구글'], ['(direct)','직접 유입'],
    ['(not set)','출처 미확인'], ['(other)','출처 미확인'], ['','출처 미확인']]).get(host) || '기타 출처';
}

function channelSummary(traffic, events) {
  const incomplete = report => !report?.metricHeaders || report.metadata?.subjectToThresholding ||
    report.metadata?.dataLossFromOtherRow || (report.rowCount || 0) !== (report.rows?.length || 0);
  if (incomplete(traffic) || incomplete(events)) return '채널별 집계 미확인';
  const groups = new Map();
  for (const report of [traffic, events]) {
    for (const row of report.rows || []) {
      const [source, content, event] = row.dimensionValues.map(d => d.value);
      const value = row.metricValues[0].value;
      const index = report === traffic ? 0 : ['','interview_apply_click','generate_lead'].indexOf(event);
      if (!/^\d+$/.test(value) || index < 0) return '채널별 집계 미확인';
      const name = channel(source, content);
      const counts = groups.get(name) || [0,0,0];
      counts[index] += Number(value);
      groups.set(name, counts);
    }
  }
  if (!groups.size) return '채널별 집계 대기 또는 데이터 없음';
  return ['채널별 방문 / 예약 버튼 클릭 / 예약 성공 (회)', ...[...groups]
    .sort((a,b) => b[1][0] - a[1][0])
    .map(([name,counts]) => name + ' · ' + counts.join(' / '))].join('\n');
}

export async function visits(day, env, fetcher = fetch, preview = false) {
  const weekly = preview || new Date(day).getUTCDay() === 0;
  const monthly = preview || day.endsWith('-01');
  const ago = n => new Date(Date.parse(day) - n * 86400000).toISOString().slice(0, 10);
  if (!weekly && !monthly) return { weekly: '', monthly: '' };
  const weeks = weekly ? [[ago(7), ago(1)], [ago(14), ago(8)]] : [];
  const months = monthly ? [1,2].map(n => {
    const date = new Date(day);
    date.setUTCMonth(date.getUTCMonth() - n, 1);
    const start = date.toISOString().slice(0,10);
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    return [start, date.toISOString().slice(0,10)];
  }) : [];
  const label = ([start,end]) => start === end ? end : start + ' ~ ' + end;
  const missing = ranges => ranges.map(range => label(range) + ' 미확인');
  const result = {
    weekly: missing(weeks).join('\n'), monthly: missing(months).join('\n') };
  if (!env.OPS_GA4_REFRESH_TOKEN) return result;
  try {
    const signal = AbortSignal.timeout(6500);
    const auth = await fetcher('https://oauth2.googleapis.com/token', {
      method: 'POST', signal, body: new URLSearchParams({
        client_id: env.OPS_GOOGLE_CLIENT_ID, client_secret: env.OPS_GOOGLE_CLIENT_SECRET,
        refresh_token: env.OPS_GA4_REFRESH_TOKEN, grant_type: 'refresh_token'
      })
    });
    if (!auth.ok) return result;
    const token = await auth.json();
    if (!token.access_token || token.scope !== 'https://www.googleapis.com/auth/analytics.readonly') return result;
    async function batch(requests) {
      const response = await fetcher('https://analyticsdata.googleapis.com/v1beta/' + property + ':batchRunReports', {
        method: 'POST', signal, headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests })
      });
      return response.ok ? (await response.json()).reports : null;
    }

    // 일요일과 1일이 겹쳐도 각 묶음은 GA4의 요청 5개 한도 안에서 독립적으로 처리한다.
    const [week, month] = await Promise.all([period(weeks, batch), period(months, batch)]);
    result.weekly = week.join('\n');
    result.monthly = month.join('\n');
  } catch {
    // 인증 장애가 있어도 통계 외의 운영 보고는 계속한다.
  }
  return result;

  async function period(ranges, batch) {
    if (!ranges.length) return [];
    const labels = ranges.map(label);
    const unknown = missing(ranges);
    try {
      const requests = ranges.map(([startDate, endDate]) => ({
        property, dateRanges: [{ startDate, endDate }],
        metrics: ['totalUsers', 'sessions', 'screenPageViews'].map(name => ({ name }))
      }));
      for (const range of requests.slice()) requests.push({
        ...range, dimensions: [{ name: 'eventName' }], metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
        dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: ['interview_apply_click', 'generate_lead'] } } }
      });
      // 채널별 조회가 실패해도 기존 방문 통계는 유지한다.
      const dimensions = [{name:'sessionSource'}, {name:'sessionManualAdContent'}];
      const [reports, channels] = await Promise.all([batch(requests), batch([
        ...requests.slice(0,2).map(r => ({...r, dimensions, metrics:[{name:'sessions'}]})),
        ...requests.slice(2).map(r => ({...r, metrics:[{name:'eventCount'}], dimensions:[...dimensions, ...r.dimensions]}))
      ]).catch(() => null)]);
      if (!reports) return unknown;
      const count = x => /^\d+$/.test(x?.value) ? x.value : '미확인';
      return ranges.map(([start, end], i) => {
        const label = labels[i];
        const missing = channels?.length !== 4 ? ' · 채널별 집계 미확인' : '';
        if (end < firstDay) return label + ' 측정 시작 전' + missing;
        const values = reports[i]?.rows?.[0]?.metricValues;
        if (values?.length !== 3) return label + ' 집계 대기 또는 데이터 없음' + missing;
        let line = label + ' 방문자 ' + count(values[0]) + '명 · 방문 ' + count(values[1]) + '회 · 조회 ' + count(values[2]) + '회';
        const events = reports[i + 2];
        const event = (name, metric = 0) => {
          const row = events?.rows?.find(r => r.dimensionValues[0].value === name);
          return row ? count(row.metricValues[metric]) : events?.metricHeaders?.[metric] && !events.metadata?.subjectToThresholding ? '0' : '미확인';
        };
        line += ' · 예약 버튼 클릭 ' + event('interview_apply_click') + '회 · 예약 성공 ' + event('generate_lead') + '회';
        const visitors = Number(count(values[0]));
        const booked = Number(event('generate_lead', 1));
        const comparable = visitors > 0 && booked <= visitors && !events?.metadata?.subjectToThresholding &&
          !reports[i].metadata?.subjectToThresholding && !events?.metadata?.dataLossFromOtherRow;
        line += ' · 방문자 예약 전환율 ' + (comparable
          ? (100 * booked / visitors).toFixed(1) + '% (' + booked + '/' + visitors + '명)' : '산출 불가');
        return line + ' (동의 기준·잠정' + (start <= firstDay ? '·부분 집계·테스트 포함 가능' : '') + ')' +
          '\n' + channelSummary(channels?.[i], channels?.[i+2]);
      });
    } catch {
      return unknown;
    }
  }
}
