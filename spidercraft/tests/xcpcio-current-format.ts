import assert from 'node:assert/strict';
import { run } from '../src/adapters/xcpcio';

const host = 'https://board-data.xcpcio.com/data/icpc/51st';
const legacyHost = 'https://board.xcpcio.com/data/icpc/51st';
const input = 'https://board.xcpcio.com/icpc/51st/warmup/?group=official';
const team = { team_id: '001', team_name: 'Team 1', organization_id: 'org', group: ['official', 'girl'], members: 'Alice、Bob', coaches: { name: 'Coach' } };
const config = {
  banner: { url: host + '/warmup/contest/banner.jpg' },
  contest_name: { texts: { 'zh-CN': '现代榜单', en: 'Modern board' }, fallback_lang: 'zh-CN' },
  start_time: '2026-12-20T09:00:00+08:00',
  end_time: '2026-12-20T10:30:00+08:00',
  freeze_time: '2026-12-20T10:14:00+08:00',
  frozen_time: 1200,
  penalty: 900,
  group: { official: '正式队伍', unofficial: '打星队伍', girl: '女队' },
  medal: { official: { gold: 1, silver: 0, bronze: 0 } },
  problems: [{ id: '01', label: 'A' }, { id: '1', label: 'B' }],
  team: { url: '../main/team.json' },
  organizations: [{ id: 'org', name: 'Example University', logo: { url: 'https://xcpcio.com/board/data/icpc/51st/warmup/organizations/30/logo.d73cf1bc.png' } }],
  options: { submission_timestamp_unit: 'millisecond' },
};
const runs = {
  r1: { team_id: '001', problem_id: '01', timestamp: 299, status: 'pe' },
  r2: { team_id: '001', problem_id: '01', timestamp: 60000, status: 'rte' },
  r3: { team_id: '001', problem_id: '01', timestamp: 65000, status: 'correct' },
  r4: { team_id: '001', problem_id: 1, timestamp: 140000, status: 'AC' },
  r6: { team_id: '001', problem_id: '01', timestamp: 66000, status: 'WA' },
  r5: { team_id: '002', problem_id: 1, timestamp: 1000, status: 'AC', is_ignore: true },
};

async function main(): Promise<void> {
  const original = globalThis.fetch;
  const requests: string[] = [];
  const fixtures = new Map<string, unknown>([
    [host + '/warmup/config.json', config],
    [host + '/main/team.json', [team, { id: '002', name: 'Star Team', group: ['unofficial'] }]],
    [host + '/warmup/run.json', runs],
  ]);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requests.push(url);
    const value = fixtures.get(url);
    return value instanceof Response ? value :
      value == null ? new Response('missing', { status: 404 }) :
      new Response(JSON.stringify(value), { status: 200 });
  }) as typeof fetch;

  try {
    const rank = await run(input);
    assert.equal(rank.contest.banner, 'assets/banner.jpg');
    assert.equal(rank.rows[0].user.avatar, 'assets/organization-30-logo.d73cf1bc.png');
    assert.equal(rank.contest.title.en, 'Modern board');
    assert.equal(rank.contest.startAt, config.start_time);
    assert.deepEqual(rank.contest.duration, [5400, 's']);
    assert.deepEqual(rank.contest.frozenDuration, [960, 's']);
    assert.deepEqual(rank.sorter.config.penalty, [15, 'min']);
    assert.deepEqual(rank.problems.map((p: any) => p.alias), ['A', 'B']);
    assert.equal(rank.rows[0].user.id, '001');
    assert.equal(rank.rows[0].user.organization, 'Example University');
    assert.deepEqual(rank.rows[0].user.teamMembers, [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Coach', role: 'coach' }]);
    assert.deepEqual(rank.rows[0].score, { value: 2, time: [1080, 's'] });
    assert.equal(rank.rows[0].statuses[0].tries, 2);
    assert.equal(rank.rows[0].statuses[0].solutions.length, 4);
    assert.deepEqual(rank.rows[0].statuses[0].solutions[0].time, [299, 'ms']);
    assert.equal(rank.rows[1].user.official, false);
    assert.equal(rank.rows[1].score.value, 0);
    assert.deepEqual(rank.series[0].rule.options.count, { value: [1, 0, 0], noTied: true });
    assert(!requests.some((url) => url.includes('organizations.json') || url.includes('warmup/team.json')));

    fixtures.set(host + '/warmup/config.json', {
      ...config, team: { '001': team }, organizations: { url: host + '/main/org.json' }
    });
    fixtures.set(host + '/main/org.json', { org: { name: 'Referenced University' } });
    const next = await run(input);
    assert.equal(next.rows[0].user.organization, 'Referenced University');

    fixtures.set(host + '/warmup/config.json', new Response('denied', { status: 403 }));
    requests.length = 0;
    await assert.rejects(run(input), /HTTP 403/);
    assert.deepEqual(requests, [host + '/warmup/config.json']);

    fixtures.delete(host + '/warmup/config.json');
    fixtures.set(legacyHost + '/warmup/config.json', { ...config, team: [team], organizations: [] });
    fixtures.set(legacyHost + '/warmup/run.json', [runs.r3]);
    assert.equal((await run(input)).rows[0].score.value, 1);
  } finally {
    globalThis.fetch = original;
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
