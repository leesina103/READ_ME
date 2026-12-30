import { koreanDay } from './domain.mjs';

const paragraphText = row => row.paragraph?.elements.map(e => e.textRun?.content ?? '').join('') ?? '';
const heading = row => row.paragraph?.paragraphStyle?.namedStyleType === 'HEADING_1';

export function interviewDocumentChange(doc, booking) {
  const rows = doc.body.content;
  const name = 'readme_booking_' + booking.id;
  const markers = doc.namedRanges?.[name]?.namedRanges ?? [];
  const date = koreanDay(booking.interview_slots.starts_at);
  const label = date + '_' + booking.name;
  const requests = [];
  const end = rows.at(-1).endIndex - 1;
  if (markers.length) {
    const ranges = markers[0].ranges;
    const index = rows.findIndex(row => row.startIndex <= ranges[0]?.startIndex && ranges[0]?.startIndex < row.endIndex);
    if (markers.length !== 1 || ranges.length !== 1 || index < 0 || !heading(rows[index]) || !/^\d{4}-\d\d-\d\d_/.test(paragraphText(rows[index]))) throw new Error('인터뷰 기록 제목과 예약 표식 확인 필요');
    const startIndex = rows[index].startIndex;
    if (booking.status === 'cancelled') {
      const next = rows.slice(index + 1).find(heading);
      // 마지막 기록은 문서 끝의 줄바꿈 대신 추가할 때 만든 빈 줄부터 지웁니다.
      const from = !next && index > 0 && paragraphText(rows[index - 1]) === '\n' ? startIndex - 1 : startIndex;
      requests.push({ deleteNamedRange: { namedRangeId: markers[0].namedRangeId } }, { deleteContentRange: { range: { startIndex: from, endIndex: next?.startIndex ?? end } } });
    } else if (!paragraphText(rows[index]).startsWith(date + '_')) {
      requests.push({ deleteContentRange: { range: { startIndex, endIndex: startIndex + 10 } } }, { insertText: { location: { index: startIndex }, text: date } });
    }
    return { requests, label };
  }
  if (booking.status === 'cancelled') return { requests, label };
  const first = rows.findIndex(row => heading(row) && paragraphText(row).trim() === '인터뷰 진행 템플릿');
  if (first < 0) throw new Error('인터뷰 진행 템플릿 제목 확인 필요');
  const next = rows.findIndex((row, i) => i > first && heading(row));
  const template = rows.slice(first, next < 0 ? undefined : next);
  let content = '\n';
  const styles = [];
  const bodyName = /^[가-힣]{3}$/.test(booking.name) ? booking.name.slice(1) : booking.name;
  for (const [i, row] of template.entries()) {
    if (!row.paragraph) throw new Error('인터뷰 템플릿의 새 요소 확인 필요');
    const startIndex = end + content.length;
    if (i === 0) content += label + ' (년생)\n';
    else for (const element of row.paragraph.elements) {
      const run = element.textRun;
      const chip = element.richLink?.richLinkProperties;
      if (!run && !chip?.uri) throw new Error('인터뷰 템플릿의 새 본문 요소 확인 필요');
      const value = run ? run.content.replaceAll('~님', bodyName + '님') : chip.title;
      const textStyle = run?.textStyle ?? { ...element.richLink.textStyle, link: { url: chip.uri } };
      const from = end + content.length;
      content += value;
      const length = value.replace(/\n$/, '').length;
      if (length && Object.keys(textStyle).length) styles.push({ updateTextStyle: { range: { startIndex: from, endIndex: from + length }, textStyle, fields: Object.keys(textStyle).join(',') } });
    }
    if (!row.paragraph.paragraphStyle) throw new Error('인터뷰 템플릿의 문단 서식 확인 필요');
    const paragraphStyle = { ...row.paragraph.paragraphStyle };
    delete paragraphStyle.headingId;
    styles.push({ updateParagraphStyle: { range: { startIndex, endIndex: startIndex + 1 }, paragraphStyle, fields: Object.keys(paragraphStyle).join(',') } });
  }
  requests.push({ insertText: { location: { index: end }, text: content } },
    { updateTextStyle: { range: { startIndex: end + 1, endIndex: end + content.length }, textStyle: {}, fields: '*' } },
    ...styles, { createNamedRange: { name, range: { startIndex: end + 11, endIndex: end + 12 } } });
  return { requests, label };
}
