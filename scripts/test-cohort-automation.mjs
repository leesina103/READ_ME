// node scripts/test-cohort-automation.mjs <PGlite 모듈 경로>
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { prepare } from './prepare-cohort-notion.mjs';
import { first, second } from '../supabase/functions/operations-worker/cohorts.mjs';
import { syncConfirmedMembers } from '../supabase/functions/operations-worker/member-progress.mjs';
import { payment, text, title, interviewResultReminder } from '../supabase/functions/operations-worker/domain.mjs';
import { stageMessages } from '../supabase/functions/operations-worker/message-templates.mjs';
import { staffSteps } from '../supabase/functions/operations-worker/meeting-agenda.mjs';

const schemas = new Map();
let writes = 0;
async function request(id, patch) {
  if (!schemas.has(id)) schemas.set(id, {});
  const properties = schemas.get(id);
  if (patch) {
    writes++;
    for (const [name, field] of Object.entries(patch.properties)) {
      assert.ok(!properties[name]);
      properties[name] = { type: Object.keys(field)[0], ...field };
    }
  }
  return { properties };
}
assert.equal((await prepare(second, request)).length, 7);
assert.equal(writes, 0);
await prepare(second, request, true);
await prepare(second, request, true);
assert.equal(writes, 7);
const member = { id: '같은사람', properties: { '이름': title('참여자'), '회비 납부': { select: { name: '납부' } }, '입금자명': text('참여자'), '실제 입금액': { number: 50000 }, '입금일': { date: { start: '2027-02-01' } } } };
for (const c of [first, second]) assert.equal(payment(member, c.number).key, 'member:같은사람:cohort:' + c.number + ':payment');
const templates = { templates: { '4': '[홈페이지 주소]/invitation/[기수 번호]', '4-2': '[기수] [홈페이지 주소]/membership/apply/[기수 번호]' } };
const page = { cohort: '2기', invitationReady: false, properties: { '인터뷰 날짜': { date: { start: '2027-01-01' } } } };
const reminder = interviewResultReminder(page, null, Date.parse('2027-01-03'), templates);
assert.match(reminder, /2기 초대장 페이지 준비 전/);
assert.doesNotMatch(reminder, /invitation/);
const apply = stageMessages(templates, '입금 확인·가입 신청서 안내', { '기수': '2기', '기수 번호': '2', '홈페이지 주소': 'https://test.invalid' });
assert.match(apply.draft, /2기 .*membership\/apply\/2/);
const schedule = { start: Date.parse('2027-01-15'), teamId: 'team' };
assert.deepEqual(staffSteps(schedule, 1, '').map(step => step.label), ['장소 예약 확인', '가이드 접근 확인', '장소 게시']);
assert.deepEqual(staffSteps(schedule, 2, '').map(step => step.label), ['장소 예약 확인', '장소 게시']);

const { PGlite } = await import(pathToFileURL(process.argv[2]).href);
const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create schema private;
    create table public.interview_applications(id uuid default gen_random_uuid(),created_at timestamptz default now(),name text,phone text,status text default 'booked', no_show boolean default false);
    insert into public.interview_applications(created_at,name,phone) values('2026-12-15','재참여','01000000000');
    create table public.membership_applications(id bigint,name text,phone text,cohort text,group_id uuid,status text,archived_at timestamptz);
    create table public.talk_groups(id uuid default gen_random_uuid(),name text,cohort text,venue text,duration_minutes int);
    create table public.talk_meetings(group_id uuid,week_number int,starts_at timestamptz,venue text);
    create table public.guide_assignments(group_id uuid,user_id uuid);
    create table public.member_invitations(name text,claimed_at timestamptz,claimed_by uuid,cohort text);
    create table public.profiles(id uuid,cohort text,full_name text,introduction_word text,bio text,cohort_message text,onboarding_completed_at timestamptz);
    create table public.talk_group_members(group_id uuid,user_id uuid,cohort text);
    create table public.completed_talk_weeks(week_number int,user_id uuid,cohort text);
    create table public.operations_state(key text,value jsonb);
    create table private.cohort_transitions(application_id bigint,target_cohort text);
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261217054626_cohort_operations.sql', import.meta.url),'utf8'));
  await db.exec(`
    insert into public.talk_groups(name,cohort) values('금요일','1기'),('토요일','2기');
    insert into public.membership_applications select case cohort when '1기' then 1 else 2 end,'재참여','01000000000',cohort,id,'approved',null from public.talk_groups;
    insert into public.membership_applications select 3,'신규','01011111111','2기',id,'approved',null from public.talk_groups where cohort='2기';
    insert into public.interview_applications(name,phone,created_at) values('신규','01011111111','2027-01-05');
    insert into private.cohort_transitions values(2,'2기');
    set role anon;
  `);
  await assert.rejects(db.query("select public.operations_agenda_data('2기')"), /permission denied/);
  await db.exec('set role service_role');
  for (const c of [first, second]) {
    const { rows: [row] } = await db.query('select public.operations_agenda_data($1) as data', [c.label]);
    assert.equal(row.data.groups.length, 1);
    assert.equal(row.data.applications.length, c.number);
    assert.equal(row.data.groups[0].name, c === first ? '금요일' : '토요일');
  }
  const list = async label => (await db.query('select * from public.operations_confirmations($1)', [label])).rows;
  assert.ok((await list('1기'))[0].booking_id);
  assert.ok((await list('2기')).find(x => x.name === '신규').booking_id);
  assert.equal((await list('2기')).find(x => x.name === '재참여').booking_id, null);
  const added = [], saved = new Map();
  const sync = () => syncConfirmedMembers({ config: second, db: (_, method, args) => list(args.p_cohort),
    state: key => saved.get(key), save: (key,value) => saved.set(key,value),
    query: source => source === second.members ? added : [],
    notion: (_, method, body) => { assert.equal(body.parent.data_source_id,second.members); added.push(body); return { id: '추가' }; }
  });
  await sync(); await sync();
  assert.equal(added.length,1);
  assert.equal(added[0].properties['회비 납부'],undefined);
  assert.equal(saved.has('confirmed:2:2'),true);
  console.log('기수별 신청·인터뷰·재참여 명단·권한·장부 키·업무판 준비 검증 통과');
} catch (error) {
  console.error(error.message, error.stack?.split('\n').slice(-3));
  process.exitCode = 1;
} finally { await db.close(); }
