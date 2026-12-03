/** @OnlyCurrentDoc */
function onEdit(event) {
  if (!event || !event.range) return;
  const edit = event.range;
  const sheet = edit.getSheet();
  if (!/^[1-6]기$/.test(sheet.getName()) || edit.getColumn() > 3) return;

  const lock = LockService.getDocumentLock();
  lock.waitLock(12000);
  try {
    const values = sheet.getRange(1, 1, sheet.getLastRow(), 4).getDisplayValues();
    const groups = statusGroups(values);
    for (const group of groups) {
      if (edit.getColumn() > group.column || edit.getLastColumn() < group.column ||
          edit.getRow() > group.end || edit.getLastRow() < group.start) continue;
      const ordered = group.items.slice().sort((a, b) =>
        a.rank - b.rank || a.number.localeCompare(b.number, 'en', { numeric: true }));
      const current = group.items.slice();
      for (let i = 0; i < ordered.length; i++) {
        const from = current.indexOf(ordered[i]);
        if (from === i) continue;
        // 위쪽으로만 옮겨 메모·드롭다운·행 높이까지 문항과 함께 이동한다.
        sheet.moveRows(sheet.getRange(group.start + from, 1), group.start + i);
        current.splice(i, 0, current.splice(from, 1)[0]);
      }
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function statusGroups(values) {
  const states = ['대기', '진행중', '완료'];
  const groups = [];
  let section = '', active;
  for (const [i, cells] of values.entries()) {
    const [first, period, number] = cells;
    if (/전체 운영 현황$/.test(first)) section = '운영';
    if (first === '회차별 책 선정') section = '책';
    if (first.startsWith('온라인 질문 ·')) section = '온라인';
    if (first.startsWith('오프라인 발제문 ·')) section = '발제';
    if (first === '인터뷰와 토의 전·중·후' || first === '참고 문서') section = '';
    const column = section === '책' ? 3 : 1;
    const rank = states.indexOf(cells[column - 1]);
    if (!section || rank < 0) { active = null; continue; }
    const isQuestion = section === '온라인' || section === '발제';
    const key = isQuestion ? section + period : section;
    if (!active || active.key !== key) {
      active = { key, column, start: i + 1, end: i + 1, items: [] };
      groups.push(active);
    }
    active.end = i + 1;
    active.items.push({ rank, number: isQuestion ? number : section === '책' ? first : '' });
  }
  return groups;
}
