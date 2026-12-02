import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'tsx/esm/api';
import { KNOWN_REPEATS, validateGamePacks } from './game-pack-validation.mjs';

function pack() {
  return {
    routes: [{ id: 'r1', name: 'Route', catchPool: ['Pikachu'] }],
    bosses: [{ id: 'b1', name: 'Boss', team: [] }],
    progression: [{ kind: 'route', routeId: 'r1' }, { kind: 'boss', bossId: 'b1' }],
  };
}
function validate(value, policy) { return validateGamePacks({ fixture: value }, policy); }

test('valid packs allow independent route/boss namespaces and do not mutate data', () => {
  const value = pack();
  value.bosses[0].id = 'r1';
  value.progression[1].bossId = 'r1';
  const before = structuredClone(value);
  assert.deepEqual(validate(value), { errors: [], warnings: [], missingCatchPools: [], uncapturableAreas: [] });
  assert.deepEqual(value, before);
});

test('duplicate and blank definition IDs fail, including unused definitions', () => {
  const value = pack();
  value.routes.push({ ...value.routes[0] }, { id: '  ' });
  value.bosses.push({ ...value.bosses[0] }, { id: '' });
  const { errors } = validate(value);
  assert.equal(errors.length, 4);
  for (const kind of ['route', 'boss']) {
    assert.ok(errors.some((error) => error.includes(`duplicate ${kind} ID`)));
    assert.ok(errors.some((error) => error.includes(`${kind} definition 3 has an empty ID`)));
  }
});

test('dangling route/boss references and unknown segment kinds identify their positions', () => {
  const value = pack();
  value.progression = [{ kind: 'route', routeId: 'missing-route' }, { kind: 'boss', bossId: 'missing-boss' }, { kind: 'typo' }];
  const { errors } = validate(value);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /position 1 references missing route missing-route/);
  assert.match(errors[1], /position 2 references missing boss missing-boss/);
  assert.match(errors[2], /position 3 has unknown kind typo/);
});

test('repeated routes and bosses fail by default', () => {
  const value = pack();
  value.progression.push(...structuredClone(value.progression));
  assert.deepEqual(validate(value).errors, [
    'fixture: repeated route:r1 at progression positions 1, 3',
    'fixture: repeated boss:b1 at progression positions 2, 4',
  ]);
});

test('repeat exceptions require exact occurrences and a reason; stale entries fail', () => {
  const value = pack();
  value.progression.push({ kind: 'boss', bossId: 'b1' });
  const exception = { kind: 'boss', id: 'b1', positions: [2, 3], reason: 'Reviewed return fight' };
  const policy = { fixture: [exception] };
  assert.equal(validate(value, policy).errors.length, 0);
  assert.match(validate(value, policy).warnings[0], /Reviewed return fight/);
  value.progression.push({ kind: 'boss', bossId: 'b1' });
  assert.equal(validate(value, policy).errors.length, 2);
  value.progression = value.progression.slice(0, 2);
  assert.match(validate(value, policy).errors[0], /stale repeat exception/);
  value.progression.push({ kind: 'boss', bossId: 'b1' });
  assert.equal(validate(value, { fixture: [{ ...exception, reason: ' ' }] }).errors.length, 2);
  assert.match(validateGamePacks({}, policy).errors[0], /unregistered pack/);
});

test('missing pools are separate from explicitly uncapturable areas; contradictory declarations fail', () => {
  const value = pack();
  value.routes = [
    { id: 'r1' }, { id: 'empty', catchPool: [] },
    { id: 'no-catches', uncapturableReason: '  No wild or gift encounters  ' },
    { id: 'blank-reason', uncapturableReason: ' ' },
  ];
  const result = validate(value);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.missingCatchPools.map((entry) => entry.routeId), ['r1', 'empty', 'blank-reason']);
  assert.deepEqual(result.uncapturableAreas, [{ gameId: 'fixture', routeId: 'no-catches', reason: 'No wild or gift encounters' }]);
  value.routes[2].catchPool = ['Pikachu'];
  assert.match(validate(value).errors[0], /both a catch pool and an uncapturable reason/);
});

test('every registered pack, including disabled Seaglass, reports existing data gaps', async () => {
  register({ tsconfig: new URL('../tsconfig.app.json', import.meta.url).pathname });
  const { GAME_REGISTRY } = await import('../src/data/games/index.ts');
  assert.equal(Object.keys(GAME_REGISTRY).length, 7);
  const result = validateGamePacks(GAME_REGISTRY, KNOWN_REPEATS);
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /platinum: repeated boss:b6.*77, 80.*issues\/15/);
  assert.equal(result.missingCatchPools.length, 20);
  assert.equal(result.missingCatchPools.filter((entry) => entry.gameId === 'emerald-seaglass').length, 10);
});
