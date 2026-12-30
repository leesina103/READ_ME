import { BOARD, MEMBERS, TASKS } from './domain.mjs';

// 명단과 업무판은 기수별로 분리하고 가계부 원장만 공유합니다.
export const first = {
  interviewDocumentId: '1KbcVIMm6HijSCScADxENp5hZoE_APBw9Rd6JuGA3EWA',
  balancePage: '428af476-cad5-817c-8180-efcddbfed368',
  number: 1, label: '1기', invitationReady: true, partyReady: true, members: MEMBERS, tasks: TASKS, board: BOARD, memberField: '회원',
  schedule: 'f0ecf5eb-e1d2-4ee3-9307-cf054eb988b6',
  rounds: ['41caf476-cad5-819f-8cc7-000b2e2a4583'],
  roots: [['414af476cad5812e8d7cd7ba638aec0b', '1기 - 관계'], ['42baf476cad5803e8acfe75e88d0c5ec', '1기(관계) 업무 현황판']],
  books: ['관계의 언어', '미움받을 용기', '말센스', '사랑의 기술'],
  sources: {
    venue: '431af476-cad5-8147-85ef-000b0cfc0628', onsite: '430af476-cad5-819a-8f76-000b0b1148af',
    promo: '42faf476-cad5-817b-9ede-000b1d6f7ae8', online: '42baf476-cad5-81f6-8827-000b89262145',
    meeting: '42baf476-cad5-8112-b9a1-000bf184deb3',
    interviews: '416af476-cad5-8083-af32-000b30de4355'
  }
};

export const second = {
  interviewDocumentId: '1hM0cuGBjolQ5pETa30r2oNtb9qVxpiOVGk4-iPQqRZ4',
  balancePage: '428af476-cad5-81f0-a317-c8808d8ed47c',
  recruitmentTarget: 20,
  number: 2, label: '2기', invitationReady: false, partyReady: false, members: '438af476-cad5-8115-9949-000b6b9f0035', tasks: '438af476-cad5-81b7-8aa4-000b4cf4f473',
  board: '42baf476-cad5-813a-8557-000b2c2c7ddc', memberField: '2기 회원',
  schedule: '438af476-cad5-8171-a2f1-000bb6ab4239',
  rounds: [
    '438af476-cad5-8157-9286-000bfb01fba8', '438af476-cad5-81d1-8a26-000bfce4f74b',
    '438af476-cad5-81ee-a78c-000bc014f458', '438af476-cad5-81d2-b7d8-000b71541ef6'
  ],
  roots: [['42baf476cad5802ab880c762a5b6aa0e', '2기 - 나'], ['438af476cad581428ceeeaf9dd40da5b', '2기(나) 업무 현황판']],
  books: ['너 자신의 이유로 살라', '아들러 성격 상담소', '나는 나로 살기로 했다', '자기 결정'],
  sources: {
    venue: '438af476-cad5-8116-8493-000bc62f8fe8', onsite: '438af476-cad5-8138-9d42-000b3d0421b8',
    promo: '438af476-cad5-8175-a944-000bfcaead64', online: '42baf476-cad5-8140-8595-000b0ca67fee'
  }
};

export const cohorts = [first, second];

export function cohortData(db, config, kind) {
  return db('rpc/operations_' + kind, 'POST', { p_cohort: config.label });
}

// 2기부터 회차별 표를 사용합니다. 마무리와 파티는 마지막 회차에 둡니다.
export async function roundRows(query, config) {
  const rows = [];
  for (const [index, id] of config.rounds.entries()) {
    for (const row of await query(id)) {
      if (config.rounds.length > 1) row.sourceRound = index + 1;
      rows.push(row);
    }
  }
  return rows;
}
