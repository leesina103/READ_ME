const headings = new Set([
  '대상별 문자 초안', '다음 7일 일정', '오늘 모임별로 할 일', '지금 할 일', '확정 후 보낼 문자 예시', '문자 보내기 전',
  '4번 · 초대하는 경우', '5번 · 이번 기수에 함께하지 못하는 경우', '① 자동 처리 결과', '② 직접 할 일',
  '③ 보낼 메시지 초안', '④ 다음 행동', '⑤ 다음 메시지 초안', '확인 링크', '예약 관리 링크'
]);
const green = '#204c3d';
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function bodyLine(line) {
  const content = line.split(/(https?:\/\/[^\s<>]+)/g).map(part => /^https?:\/\//.test(part)
    ? `<a href="${escape(part)}" style="color:${green};overflow-wrap:anywhere;word-break:break-all;">${escape(part)}</a>` : escape(part)).join('');
  if (/^(?:\d{4}-\d{2}-\d{2}\([월화수목금토일]\)$|오늘 · [\d-]+번 · |\d+\. .+ · (?:장소 안내|질문 작성 여부 확인))/.test(line)) return '<strong>' + content + '</strong><br>';
  // 문자 초안을 복사할 때 빈 줄과 탭도 그대로 남깁니다.
  return (line ? '<span style="white-space:pre-wrap;overflow-wrap:anywhere;">' + content + '</span>' : '') + '<br>';
}

function checkTable(lines) {
  const rows = lines.map(line => {
    const [name, ...details] = line.split(' · ');
    const result = details.join(' · ');
    const color = /^(실패|미실행)/.test(result) ? '#a33529' : /^(정상|통과)/.test(result) ? green : '#805512';
    const cell = 'padding:9px 0;border-bottom:1px solid #dce5df;vertical-align:top;';
    return `<tr><th scope="row" style="${cell}width:43%;text-align:left;font-weight:400;">${escape(name)}</th><td style="${cell}color:${color};text-align:right;font-weight:700;">${escape(result)}</td></tr>`;
  });
  return `<table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px;line-height:1.6;">${rows.join('')}</table>`;
}

function section(heading, lines) {
  const summary = ['지금 할 일', '② 직접 할 일', '오늘 모임별로 할 일'].includes(heading);
  const draft = heading.includes('초안') || heading.includes('문자 예시') || /^[45]번 · /.test(heading);
  const box = summary || draft ? `padding:14px 16px;background:${summary ? '#edf6ef' : '#f6f7f6'};border-radius:8px;` : '';
  const title = heading ? `<h2 style="color:${green};font-size:16px;line-height:1.5;margin:0 0 8px;">${escape(heading)}</h2>` : '';
  const checks = heading === '① 자동 처리 결과' && lines.length && lines.every(line => /^(가입 인증 안내|로그인( 점검)?|예약 시간 선택|토크방|로그아웃·재접근 제한) · /.test(line));
  return `<div style="margin-top:22px;${box}">${title}${checks ? checkTable(lines) : lines.map(bodyLine).join('')}</div>`;
}

export function emailHtml(text, subject = 'READ ME') {
  const lines = text.split('\n');
  const daily = /^\d{4}-\d{2}-\d{2} 기준 · READ ME 운영 할 일$/.test(lines[0]);
  const title = daily ? lines.shift() : subject.replace(/^\[READ ME\] /, '');
  let heading = '', body = '', start = 0;
  for (let i = 0; i <= lines.length; i++) {
    const line = lines[i];
    if (i < lines.length && !headings.has(line) && line !== '────────') continue;
    const content = lines.slice(start, i);
    if (content[0] === '' && !heading.includes('초안')) content.shift();
    if (content.at(-1) === '') content.pop();
    if (heading || content.length) body += section(heading, content);
    if (line === '────────') body += '<hr style="border:0;border-top:2px solid #cbdcd2;margin:28px 0;">';
    heading = line === '────────' ? '' : line;
    start = i + 1;
  }
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#fff;color:#222;"><div style="max-width:620px;margin:0 auto;padding:22px 16px;font-family:'Apple SD Gothic Neo','Malgun Gothic',Arial,sans-serif;font-size:14px;line-height:1.6;overflow-wrap:anywhere;word-break:keep-all;">
<h1 style="margin:0;font-size:20px;line-height:1.45;text-wrap:balance;">${escape(title)}</h1>${body}</div></body></html>`;
}
