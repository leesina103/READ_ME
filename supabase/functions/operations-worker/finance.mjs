import { LEDGER, readText } from './domain.mjs';
import { cohorts } from './cohorts.mjs';

const categories = ['대관료','홍보비','간식비','준비물비','가이드비','시스템 운영비','기타'];
const won = n => Math.round(n).toLocaleString('ko-KR') + '원';
const sum = rows => rows.reduce((total, p) => total + p['금액'].number, 0);

// 1회차에 기록한 대관 건수와 평균 단가를 이후 회차의 미기록분에만 적용한다.
function remainingRent(rows, rounds) {
  const counts = Array(rounds).fill(0);
  let first = 0;
  for (const p of rows) {
    const round = Number(readText(p['내역']).match(/(\d+)\s*회차/)?.[1]);
    if (!(round >= 1 && round <= rounds)) return;
    counts[round - 1]++;
    if (round === 1) first += p['금액'].number;
  }
  if (!first || counts.some(n => n > counts[0])) return;
  return Math.round(first * (rounds - rows.length / counts[0]));
}

function cohortFinance(config, rows, roster) {
  const { label, memberField, books } = config;
  const valid = rows.filter(p => p['확인 상태']?.select?.name === '확인 완료' &&
    Number.isSafeInteger(p['금액']?.number) && p['금액'].number > 0 &&
    ['수입','지출','환불'].includes(p['구분']?.select?.name));
  const pending = rows.length - valid.length;
  const note = pending ? ' · 확인 필요 ' + pending + '건 제외' : '';
  if (!valid.length) return { summary: label + ' · 확인된 거래 없음' + note, details: [] };
  const byType = type => valid.filter(p => p['구분'].select.name === type);
  const receipts = byType('수입'), expenses = byType('지출');
  const income = sum(receipts), cost = sum(expenses), refunds = sum(byType('환불'));
  const balance = income - cost - refunds;
  const summary = label + ' · 수입 ' + won(income) + ' · 지출 ' + won(cost) + ' · 환불 ' + won(refunds) + ' · 잔액 ' + won(balance) + note;
  const category = p => p['지출 카테고리']?.select?.name;
  const breakdown = categories.map(c => [c, sum(expenses.filter(p => category(p) === c))]);
  const unknown = sum(expenses.filter(p => !categories.includes(category(p))));
  breakdown.push(['미분류', unknown]);
  const details = [];
  if (cost) details.push(breakdown.filter(([,n]) => n).map(([c,n]) => c + ' ' + won(n)).join(' · '));

  const fees = receipts.filter(p => p[memberField]?.relation?.length === 1);
  const ids = new Set(fees.map(p => p[memberField].relation[0].id));
  const paid = roster?.members?.filter(({properties:p}) => p['역할']?.select?.name === '회원' &&
    p['참여 상태']?.select?.name === '확정' && p['회비 납부']?.select?.name === '납부');
  const count = paid?.length;
  const matched = count && count === ids.size && fees.length === count && paid.every(m => ids.has(m.id));
  if (matched) details.push('유료 회원 ' + count + '명 · 1인당 평균 회비 ' + won(sum(fees)/count) + ' · 지출 ' + won(cost/count));
  const rent = remainingRent(expenses.filter(p => category(p) === '대관료'), books.length);
  if (pending || unknown || rent == null) {
    details.push('예상 손익 보류 · ' + (pending || unknown ? '미확인 거래 또는 지출 분류 확인' : '회차별 대관료 확인 필요'));
  } else {
    const projected = balance - rent;
    details.push('추가 예상 대관료 ' + won(rent) + ' · 예상 잔액 ' + won(projected) +
      (income ? ' · 수입 대비 ' + (100 * projected / income).toFixed(1) + '%' : ''));
    if (matched && fees.length === receipts.length) {
      const required = Math.ceil((cost + rent + refunds) * count / income);
      details.push('손익분기점 약 ' + required + '명 · 추가 ' + Math.max(0, required-count) + '명 필요');
    } else details.push('손익분기점 보류 · 회원별 회비와 수입 대조 필요');
  }
  return { summary, details };
}

export async function finances(query, rosters) {
  try {
    const rows = (await query(LEDGER)).map(row => row.properties);
    const reports = cohorts.map(c => cohortFinance(c, rows.filter(p => p['기수']?.number === c.number), rosters.get(c.label)));
    const omitted = rows.filter(p => !cohorts.some(c => c.number === p['기수']?.number)).length;
    const header = '기수별 누적 손익 · 확인 완료 기준' + (omitted ? ' · 대상 기수 외 또는 미지정 ' + omitted + '건 제외' : '');
    const weekly = [header, ...reports.map(r => r.summary)].join('\n');
    const monthly = [header, ...reports.flatMap(r => [r.summary, ...r.details]),
      '예상 기준 · 1회차 대관 건수와 평균 단가 유지, 그 외 추가 비용 제외. 손익분기점은 현재 평균 회비와 동일한 비용 총액 기준.'].join('\n');
    return {weekly, monthly};
  } catch {
    const message = '기수별 누적 손익 · 가계부 조회 또는 집계 실패';
    return {weekly:message, monthly:message};
  }
}
