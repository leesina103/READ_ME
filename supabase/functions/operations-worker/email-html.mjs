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

const anchors = { '기한 지남': 'readme-overdue', '오늘 마감': 'readme-today', '다음 7일 일정': 'readme-next' };
function overview(lines) {
  const counts = lines[0]?.match(/^기한 지남 (\d+)건 · 오늘 마감 (\d+)건 · 다음 7일 (\d+)건$/);
  const stats = counts ? ['기한 지남', '오늘 마감', '다음 7일'].map((label, i) => {
    const color = i === 0 && Number(counts[1]) ? '#aa3025' : green;
    const id = anchors[i === 2 ? '다음 7일 일정' : label];
    return `<td style="width:33%;text-align:center;font-size:13px;"><a href="#${id}" style="display:block;color:${color};text-decoration:none;">${label}<br><strong style="font-size:19px;text-decoration:underline;">${counts[i+1]}건</strong></a></td>`;
  }).join('') : '';
  const links = [];
  const rows = lines.slice(counts ? 1 : 0).map(line => {
    const link = line.match(/^(예약 화면 보기|인터뷰 관리) (https:\/\/\S+)$/);
    if (link) {
      links.push(`<a href="${escape(link[2])}" style="color:${green};">${link[1]}</a>`);
      return '';
    }
    const warning = /미확인|확인 필요|점검 필요|오류 [1-9]|실패|HTTP \d/.test(line);
    const content = escape(line).replace(/^(모임 준비|서비스 점검|오늘의 제안|전날 방문|주간 방문) · /, '<strong>$1</strong>　');
    return `<div style="margin-top:5px;color:${warning ? '#aa3025' : '#233b32'};">${content}</div>`;
  });
  const table = stats ? `<table style="width:100%;table-layout:fixed;background:#fff;padding:5px 0;margin-bottom:10px;"><tr>${stats}</tr></table>` : '';
  return table + rows.join('') + '<div style="margin-top:9px;">' + links.join('　·　') + '</div>';
}

function taskLines(lines) {
  const output = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line && /^(기한 지남|오늘 마감|추가 확인|【.+】)$/.test(lines[i-1])) continue;
    if (/^【.+】$/.test(line)) {
      output.push(`<div style="color:#51645c;font-size:13px;margin:6px 0;">${escape(line)}</div>`);
      continue;
    }
    if (line === '기한 지남' || line === '오늘 마감' || line === '추가 확인') {
      const anchor = anchors[line] ? ` id="${anchors[line]}" name="${anchors[line]}"` : '';
      output.push(`<a${anchor} style="color:${line === '기한 지남' ? '#aa3025' : green};"><strong>${line}</strong></a><br>`);
    } else if (/^[□•] /.test(line) && /^https:\/\/(?:app\.|www\.)?notion\.(?:com|so)\/\S+$/.test(lines[i+1])) {
      const docs = [];
      const title = line.slice(2).replace(/\[([^\]]+)\]\((https:\/\/docs\.google\.com\/[^)\s]+)\)/g, (_, label, url) => {
        docs.push(`<a href="${escape(url)}" style="color:${green};">${escape(label)} 열기</a>`);
        return label;
      });
      output.push(`${line[0]} <a href="${escape(lines[++i])}" style="color:${green};text-decoration:underline;">${escape(title)}</a>${docs.length ? '<br>' + docs.join(' · ') : ''}<br>`);
    } else {
      const board = line.match(/^(\d+기 업무 현황판) · (https:\/\/app\.notion\.com\/p\/\S+)$/);
      output.push(board ? `<a href="${escape(board[2])}" style="color:${green};">${escape(board[1])}</a><br>` : bodyLine(line));
    }
  }
  return output.join('');
}

function section(heading, lines, daily) {
  const summary = ['지금 할 일', '② 직접 할 일', '오늘 모임별로 할 일'].includes(heading);
  const draft = heading.includes('초안') || heading.includes('문자 예시') || /^[45]번 · /.test(heading);
  const box = summary || draft ? `padding:14px 16px;background:${summary ? '#edf6ef' : '#f6f7f6'};border-radius:8px;` : '';
  const title = heading ? `<h2 style="color:${green};font-size:16px;line-height:1.5;margin:0 0 8px;">${escape(heading)}</h2>` : '';
  const checks = heading === '① 자동 처리 결과' && lines.length && lines.every(line => /^(가입 인증 안내|로그인( 점검)?|예약 시간 선택|토크방|로그아웃·재접근 제한) · /.test(line));
  const agenda = daily && (heading === '지금 할 일' || heading === '다음 7일 일정');
  const linkedTitle = agenda && heading === '다음 7일 일정'
    ? title.replace(heading, '<a id="readme-next" name="readme-next" style="color:inherit;">다음 7일 일정</a>') : title;
  const content = agenda ? taskLines(lines) : checks ? checkTable(lines) : lines.map(bodyLine).join('');
  return `<div style="margin-top:22px;${box}">${linkedTitle}${content}</div>`;
}

export function emailHtml(text, subject = 'READ ME') {
  const lines = text.split('\n');
  const daily = /^\d{4}-\d{2}-\d{2} 기준 · READ ME 운영 할 일$/.test(lines[0]);
  const title = daily || /^\d{4}-\d{2}-\d{2} READ ME 운영 브리핑$/.test(lines[0]) ? lines.shift() : subject.replace(/^\[READ ME\] /, '');
  let heading = '', body = '', start = 0;
  if (daily && lines[1] === '오늘의 운영 요약' && lines.includes('지금 할 일')) {
    start = lines.indexOf('지금 할 일');
    body = `<div style="margin-top:14px;padding:13px 16px;background:#edf6ef;border-radius:8px;"><h2 style="font-size:16px;color:${green};margin:0 0 8px;">오늘의 운영 요약</h2>${overview(lines.slice(2, start).filter(Boolean))}</div>`;
  }
  for (let i = start; i <= lines.length; i++) {
    const line = lines[i];
    if (i < lines.length && !headings.has(line) && line !== '────────') continue;
    const content = lines.slice(start, i);
    if (content[0] === '' && !heading.includes('초안')) content.shift();
    if (content.at(-1) === '') content.pop();
    if (heading || content.length) body += section(heading, content, daily);
    if (line === '────────') body += '<hr style="border:0;border-top:2px solid #cbdcd2;margin:28px 0;">';
    heading = line === '────────' ? '' : line;
    start = i + 1;
  }
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#fff;color:#222;"><div style="max-width:620px;margin:0 auto;padding:22px 16px;font-family:'Apple SD Gothic Neo','Malgun Gothic',Arial,sans-serif;font-size:14px;line-height:1.6;overflow-wrap:anywhere;word-break:keep-all;">
<h1 style="margin:0;font-size:20px;line-height:1.45;text-wrap:balance;">${escape(title)}</h1>${body}</div></body></html>`;
}
