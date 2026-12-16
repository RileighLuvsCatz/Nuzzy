import assert from 'node:assert/strict';
import { test, afterEach } from 'node:test';
import { register } from 'tsx/esm/api';
import { JSDOM } from 'jsdom';
import { createElement as h, act, StrictMode } from 'react';

register({ tsconfig: './tsconfig.app.json' });
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document,
  localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
});
globalThis.fetch = async () => ({ ok: false });
const { createRoot } = await import('react-dom/client');
const { MemoryRouter, Routes, Route } = await import('react-router-dom');
const { default: Navbar } = await import('../src/components/NavBar.tsx');
const { default: Sprite } = await import('../src/components/PokemonSprite.tsx');
const { default: Landing } = await import('../src/pages/Landing.tsx');
const { default: NewRun } = await import('../src/pages/NewRun.tsx');
const { default: Tracker } = await import('../src/pages/Tracker.tsx');
const { default: Box } = await import('../src/pages/Box.tsx');
const { default: Graveyard } = await import('../src/pages/Graveyard.tsx');
const storage = await import('../src/run/storage.ts');
const { useActiveRun } = await import('../src/run/useActiveRun.ts');
const container = document.getElementById('root');
let root;
async function render(element) {
  root ??= createRoot(container);
  await act(async () => root.render(h(StrictMode, null, h(MemoryRouter, null, element))));
}
async function click(element) {
  assert.ok(element);
  await act(async () => element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })));
}
function run(name) {
  return storage.createRun({ name, gameId: 'emerald' });
}
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = undefined;
  localStorage.clear();
  globalThis.fetch = async () => ({ ok: false });
});

test('menu refreshes on every open after creating and renaming saved runs', async () => {
  const first = run('First run');
  storage.saveRun(first);
  await render(h(Navbar));
  const toggle = () => container.querySelector('[aria-label="Load Run"]');
  await click(toggle());
  assert.match(container.textContent, /First run/);
  await click(toggle());
  storage.saveRun({ ...first, name: 'Renamed run' });
  storage.saveRun(run('New run'));
  await click(toggle());
  assert.match(container.textContent, /Renamed run/);
  assert.match(container.textContent, /New run/);
  assert.doesNotMatch(container.textContent, /First run/);
});

test('run menu downloads the current whole library and cleans up download resources', async () => {
  const first = { ...run('First é adventure'), gameTitle: 'Pokémon Emerald', encounters: [
    { id: 'catch', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Dead' },
  ] };
  const second = run('Second');
  delete second.gameTitle;
  storage.saveRun(first);
  storage.saveRun(second);
  localStorage.setItem('nuzzy:poke-sprites:v1', 'sprite data');
  localStorage.setItem('nuzzy:poke-types:v1', 'type data');
  await render(h(Navbar));
  await click(container.querySelector('[aria-label="Load Run"]'));
  // Export must read at click time, even if the library changed after opening.
  await act(async () => storage.setActiveRun(first.id));
  const before = { ...localStorage };
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const originalClick = dom.window.HTMLAnchorElement.prototype.click;
  let blob, filename, attached, revoked;
  URL.createObjectURL = value => { blob = value; return 'blob:backup'; };
  URL.revokeObjectURL = value => { revoked = value; };
  dom.window.HTMLAnchorElement.prototype.click = function () {
    filename = this.download;
    attached = document.body.contains(this);
    assert.equal(this.getAttribute('href'), 'blob:backup');
  };
  try {
    const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'Export all runs');
    assert.equal(button.tabIndex, 0);
    await click(button);
    assert.equal(blob.type, 'application/json');
    assert.deepEqual(JSON.parse(await blob.text()), {
      schemaVersion: 2, runs: [first, second], activeRunId: first.id,
    });
    assert.match(filename, /^nuzzy-runs-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(attached, true);
    assert.equal(document.querySelector('a[download]'), null);
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(revoked, 'blob:backup');
    assert.deepEqual({ ...localStorage }, before);
    assert.equal(container.querySelector('[role="alert"]'), null);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    dom.window.HTMLAnchorElement.prototype.click = originalClick;
  }
});

test('run menu offers export without an active run and reports download failures for retry', async () => {
  await render(h(Navbar));
  await click(container.querySelector('[aria-label="Load Run"]'));
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'Export all runs');
  const originalCreate = URL.createObjectURL;
  URL.createObjectURL = () => { throw new Error('Download unavailable'); };
  try {
    await click(button);
    assert.match(container.querySelector('[role="alert"]').textContent, /Could not start the download/);
    assert.equal(localStorage.getItem('nuzzy_run_library'), null);
    await click(container.querySelector('[aria-label="Load Run"]'));
    await click(container.querySelector('[aria-label="Load Run"]'));
    assert.equal(container.querySelector('[role="alert"]'), null);
  } finally {
    URL.createObjectURL = originalCreate;
  }
});

for (const activeRunId of [null, 'missing-run']) {
  test(`library export preserves saved data when active ID is ${activeRunId}`, () => {
    const saved = run('Inactive adventure');
    delete saved.gameTitle;
    const library = { schemaVersion: 2, runs: [saved], activeRunId };
    localStorage.setItem('nuzzy_run_library', JSON.stringify(library));
    const before = localStorage.getItem('nuzzy_run_library');
    assert.deepEqual(JSON.parse(storage.serializeRunLibrary()), library);
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  });
}

test('library export supports an empty library and migrates a legacy single-run save', () => {
  assert.deepEqual(JSON.parse(storage.serializeRunLibrary()), {
    schemaVersion: 2, runs: [], activeRunId: null,
  });
  assert.equal(localStorage.getItem('nuzzy_run_library'), null);
  const legacy = { ...run('Legacy adventure'), gameTitle: 'Pokémon Emerald', encounters: [
    { id: 'legacy-catch', location: 'Route 101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Alive' },
  ] };
  localStorage.setItem('nuzzy_run', JSON.stringify(legacy));
  const exported = JSON.parse(storage.serializeRunLibrary());
  assert.equal(exported.schemaVersion, 2);
  assert.equal(exported.activeRunId, legacy.id);
  assert.deepEqual(exported.runs, [{ ...legacy, encounters: [
    { id: 'legacy-catch', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Team' },
  ] }]);
  assert.equal(localStorage.getItem('nuzzy_run'), null);
  assert.deepEqual(JSON.parse(localStorage.getItem('nuzzy_run_library')), exported);
});

test('species changes reset loading and failures and ignore outdated pending results', async () => {
  const pending = new Map();
  globalThis.fetch = (url) => new Promise(resolve => pending.set(url.split('/').at(-1), resolve));
  const finish = async (species, url) => act(async () => pending.get(species)({
    ok: true, json: async () => ({ sprites: { front_default: url } }),
  }));
  await render(h(Sprite, { species: 'Old' }));
  await render(h(Sprite, { species: 'New' }));
  assert.ok(container.querySelector('.animate-pulse'));
  await finish('new', '/new.png');
  await finish('old', '/old.png');
  assert.equal(container.querySelector('img').getAttribute('src'), '/new.png');
  await render(h(Sprite, { species: 'Missing' }));
  assert.equal(container.querySelector('img'), null);
  assert.ok(container.querySelector('.animate-pulse'));
  await finish('missing', null);
  assert.equal(container.textContent, '?');
  await render(h(Sprite, { species: 'Recovered' }));
  assert.ok(container.querySelector('.animate-pulse'));
  await finish('recovered', '/recovered.png');
  await act(async () => container.querySelector('img').dispatchEvent(new dom.window.Event('error')));
  assert.equal(container.textContent, '?');
  await render(h(Sprite, { species: 'New' }));
  assert.equal(container.querySelector('img').getAttribute('src'), '/new.png');
});

for (const Page of [Tracker, Box, Graveyard]) {
  test(`${Page.name} follows switching and clearing without writing on render`, async () => {
    const first = run('First adventure');
    const second = run('Second adventure');
    storage.saveRun(first);
    storage.saveRun(second);
    storage.setActiveRun(first.id);
    await render(h(Page));
    assert.match(container.textContent, /First adventure/);
    await act(async () => storage.setActiveRun(second.id));
    assert.match(container.textContent, /Second adventure/);
    assert.doesNotMatch(container.textContent, /First adventure/);
    assert.equal(storage.loadActiveRun().id, second.id);
    await act(async () => { storage.deleteRun(first.id); storage.deleteRun(second.id); });
    assert.match(container.textContent, /No active run found/);
    assert.equal(storage.loadActiveRun(), null);
  });
}

test('edits persist across remounts and stale handlers cannot edit or reactivate a previous run', async () => {
  const first = run('First');
  const second = run('Second');
  storage.saveRun(first);
  storage.saveRun(second);
  storage.setActiveRun(first.id);
  let edit;
  function Editor() {
    const [current, update] = useActiveRun();
    edit = update;
    return h('p', null, current?.name);
  }
  await render(h(Editor));
  const staleEdit = edit;
  await act(async () => edit(current => ({ ...current, name: 'Edited', encounters: [
    { id: 'catch', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Boxed' },
  ] })));
  await act(async () => storage.setActiveRun(second.id));
  await act(async () => staleEdit(current => ({ ...current, name: 'Stale' })));
  assert.equal(storage.loadActiveRun().id, second.id);
  assert.equal(storage.listRuns().find(r => r.id === first.id).name, 'Edited');
  await act(async () => root.unmount());
  root = undefined;
  storage.setActiveRun(first.id);
  await render(h(Editor));
  assert.equal(container.textContent, 'Edited');
  assert.equal(storage.loadActiveRun().encounters[0].nickname, 'Pup');
  await act(async () => edit(current => ({ ...current, encounters: current.encounters.map(e => ({ ...e, status: 'Dead' })) })));
  assert.equal(storage.loadActiveRun().encounters[0].status, 'Dead');
});

for (const status of ['Team', 'Boxed', 'Dead']) {
  test(`confirmed ${status} deletion persists by ID and updates route, Box, and Graveyard`, async () => {
    const first = { ...run('First'), encounters: [
      { id: 'target', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Twin', status },
      { id: 'keep', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Twin', status },
    ] };
    const second = { ...run('Second'), encounters: [...first.encounters] };
    storage.saveRun(second);
    storage.saveRun(first);
    await render(h('div', null, h(Tracker), h(Box), h(Graveyard)));
    const route = () => [...container.querySelectorAll('section')].find(section => section.querySelector('h3')?.textContent === 'Route 101');
    const button = (label) => [...route().querySelectorAll('button')].find(item => item.textContent === label);
    const before = localStorage.getItem('nuzzy_run_library');
    const speciesPicker = () => route().querySelector('[aria-label="Pokémon for Route 101"]');
    assert.equal(speciesPicker(), null);
    assert.equal(route().querySelector('input'), null);
    await click(button('Delete'));
    const group = container.querySelector('[aria-label="Confirm encounter deletion"]');
    assert.match(group.textContent, /Delete Twin \(Poochyena\) from Route 101\? This cannot be undone/);
    assert.equal(document.activeElement.textContent, 'Cancel');
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
    await click(button('Cancel'));
    assert.equal(document.activeElement, button('Delete'));
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
    await click(button('Delete'));
    await act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(container.querySelector('[aria-label="Confirm encounter deletion"]'), null);
    assert.equal(document.activeElement, button('Delete'));
    await click(button('Delete'));
    await click(button('Confirm delete'));
    assert.deepEqual(storage.loadActiveRun().encounters, [first.encounters[1]]);
    assert.deepEqual(storage.listRuns().find(item => item.id === second.id), second);
    assert.match(route().textContent, /1 encounter\b/);
    assert.equal(speciesPicker(), null);
    assert.equal(route().querySelector('input'), null);
    assert.equal(document.activeElement, route().querySelector('h3'));
    // One remaining Twin in Tracker and one in its corresponding destination view.
    assert.equal([...container.querySelectorAll('span')].filter(item => item.textContent === 'Twin').length, 2);
    if (status === 'Team') assert.match(container.textContent, /1 \/ 6/);
    if (status === 'Dead') assert.match(container.textContent, /1 fallen/);
    await act(async () => root.unmount());
    root = undefined;
    await render(h(Tracker));
    assert.equal(speciesPicker(), null);
    assert.equal(route().querySelector('input'), null);
    assert.equal(route().querySelectorAll('[aria-label="Delete Twin (Poochyena)"]').length, 1);
    await click(button('Delete'));
    await click(button('Confirm delete'));
    assert.deepEqual(storage.loadActiveRun().encounters, []);
    assert.match(route().textContent, /0 encounters/);
    assert.equal(speciesPicker().disabled, false);
    assert.ok(route().querySelector('input'));
    assert.ok(button('Log'));
    assert.match(container.textContent, /No encounters logged yet/);
  });
}

test('switching runs clears a pending encounter deletion', async () => {
  const first = { ...run('First'), encounters: [
    { id: 'shared', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'First pup', status: 'Team' },
  ] };
  const second = { ...run('Second'), encounters: [{ ...first.encounters[0], nickname: 'Second pup' }] };
  storage.saveRun(second);
  storage.saveRun(first);
  await render(h(Tracker));
  await click(container.querySelector('[aria-label="Delete First pup (Poochyena)"]'));
  await act(async () => storage.setActiveRun(second.id));
  assert.equal(container.querySelector('[aria-label="Confirm encounter deletion"]'), null);
  assert.deepEqual(storage.listRuns().find(item => item.id === first.id), first);
  assert.deepEqual(storage.loadActiveRun(), second);
});

function trackerTotals() {
  const summary = container.querySelector('dl[aria-label="Encounter totals"]');
  assert.ok(summary);
  return Object.fromEntries([...summary.children].map(item => [
    item.querySelector('dt').textContent, Number(item.querySelector('dd').textContent),
  ]));
}

async function changeValue(element, value) {
  assert.ok(element);
  const prototype = element.tagName === 'INPUT'
    ? dom.window.HTMLInputElement.prototype : dom.window.HTMLSelectElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new dom.window.Event(element.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }));
  });
}

test('tracker totals start at zero and update after logging and status changes', async () => {
  storage.saveRun(run('Fresh adventure'));
  await render(h(Tracker));
  assert.deepEqual(trackerTotals(), { Team: 0, Boxed: 0, Dead: 0, Total: 0 });
  const summary = container.querySelector('dl[aria-label="Encounter totals"]');
  assert.ok(summary.compareDocumentPosition(container.querySelector('h2')) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(summary.getAttribute('aria-live'), 'polite');
  const starter = container.querySelector('h3').closest('section');
  await changeValue(starter.querySelector('input'), 'Leaf');
  await click([...starter.querySelectorAll('button')].find(button => button.textContent === 'Log'));
  assert.deepEqual(trackerTotals(), { Team: 1, Boxed: 0, Dead: 0, Total: 1 });
  const status = () => container.querySelector('[aria-label="Status for Leaf"]');
  await changeValue(status(), 'Boxed');
  assert.deepEqual(trackerTotals(), { Team: 0, Boxed: 1, Dead: 0, Total: 1 });
  await changeValue(status(), 'Dead');
  assert.deepEqual(trackerTotals(), { Team: 0, Boxed: 0, Dead: 1, Total: 1 });
  assert.equal(storage.loadActiveRun().encounters[0].status, 'Dead');
  const analytics = [...container.querySelectorAll('section')].find(section => section.querySelector('h2')?.textContent === 'Run analytics');
  assert.match(analytics.textContent, /100%/);
  assert.match(analytics.textContent, /\(1 each\)/);
  await act(async () => root.unmount());
  root = undefined;
  await render(h(Tracker));
  assert.deepEqual(trackerTotals(), { Team: 0, Boxed: 0, Dead: 1, Total: 1 });
});

test('tracker totals count all saved encounters and follow the active run', async () => {
  const first = { ...run('Older adventure'), encounters: [
    ...Array.from({ length: 8 }, (_, index) => ({
      id: `team-${index}`, routeId: 'route-101', pokemon: 'Poochyena', nickname: `Pup ${index}`, status: 'Team',
    })),
    { id: 'reserve', routeId: 'route-101', pokemon: 'Zigzagoon', nickname: 'Zig', status: 'Boxed' },
    { id: 'fallen', routeId: 'old-route-id', pokemon: 'Wurmple', nickname: 'Worm', status: 'Dead' },
  ] };
  const second = run('Empty adventure');
  storage.saveRun(second);
  storage.saveRun(first);
  const saved = localStorage.getItem('nuzzy_run_library');
  await render(h(Tracker));
  assert.deepEqual(trackerTotals(), { Team: 8, Boxed: 1, Dead: 1, Total: 10 });
  assert.equal(localStorage.getItem('nuzzy_run_library'), saved);
  await act(async () => storage.setActiveRun(second.id));
  assert.deepEqual(trackerTotals(), { Team: 0, Boxed: 0, Dead: 0, Total: 0 });
  await act(async () => storage.setActiveRun(first.id));
  assert.deepEqual(trackerTotals(), { Team: 8, Boxed: 1, Dead: 1, Total: 10 });
  await act(async () => { storage.deleteRun(first.id); storage.deleteRun(second.id); });
  assert.equal(container.querySelector('dl[aria-label="Encounter totals"]'), null);
});

for (const Page of [Tracker, Box, Graveyard]) {
  for (const activeRunId of [null, 'missing-run']) {
    test(`${Page.name} resumes a chosen save with active ID ${activeRunId}`, async () => {
      const first = run('Older adventure');
      first.createdAt = '2026-01-01T00:00:00.000Z';
      first.gameTitle = 'Pokémon Emerald';
      const second = run('Newer adventure');
      second.createdAt = '2026-02-01T00:00:00.000Z';
      localStorage.setItem('nuzzy_run_library', JSON.stringify({
        schemaVersion: 2, runs: [first, second], activeRunId,
      }));
      const before = localStorage.getItem('nuzzy_run_library');
      await render(h(Page));
      assert.match(container.textContent, /Resume a saved run/);
      assert.equal(container.querySelector('a[href="/new-run"]').textContent, 'Start a new run');
      const buttons = [...container.querySelectorAll('button')];
      assert.equal(buttons.length, 2);
      assert.match(buttons[0].textContent, /Newer adventure/);
      assert.match(buttons[0].textContent, /emerald/);
      assert.match(buttons[1].textContent, /Pokémon Emerald/);
      assert.equal(localStorage.getItem('nuzzy_run_library'), before);
      await click(buttons[1]);
      assert.equal(storage.loadActiveRun().id, first.id);
      assert.match(container.querySelector('h1').textContent, /Older adventure/);
      assert.doesNotMatch(container.textContent, /No active run found/);
      assert.deepEqual(storage.listRuns(), [first, second]);
      await act(async () => root.unmount());
      root = undefined;
      await render(h(Page));
      assert.match(container.querySelector('h1').textContent, /Older adventure/);
    });
  }

  test(`${Page.name} offers new-run creation with an empty library`, async () => {
    await render(h(Page));
    assert.match(container.textContent, /No saved runs yet/);
    assert.doesNotMatch(container.textContent, /Resume a saved run/);
    assert.equal(container.querySelector('button'), null);
    assert.ok(container.querySelector('a[href="/new-run"]'));
    assert.equal(localStorage.getItem('nuzzy_run_library'), null);
  });
}


function editForm() {
  return container.querySelector('form[aria-label^="Edit encounter"]');
}
function editRoute() {
  return [...container.querySelectorAll('section')].find(section => section.querySelector('h3')?.textContent === 'Route 101');
}
async function submitEdit() {
  await act(async () => editForm().dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
}

for (const status of ['Team', 'Boxed', 'Dead']) {
  test(`editing a ${status} encounter persists by ID and updates shared views`, async () => {
    const target = { id: 'target', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Twin', status };
    const first = { ...run('First'), encounters: [target, { ...target, id: 'keep' }] };
    const second = { ...run('Second'), encounters: [target] };
    storage.saveRun(second);
    storage.saveRun(first);
    await render(h('div', null, h(Tracker), h(Box), h(Graveyard)));
    const before = localStorage.getItem('nuzzy_run_library');
    await click(editRoute().querySelector('button[aria-label^="Edit "]'));
    assert.equal(editForm().querySelector('select').value, 'Poochyena');
    assert.equal(editForm().querySelector('input').value, 'Twin');
    assert.equal(document.activeElement, editForm().querySelector('select'));
    for (const control of editForm().querySelectorAll('select, input')) {
      assert.ok(editForm().querySelector(`label[for="${control.id}"]`));
    }
    await changeValue(editForm().querySelector('select'), 'Wurmple');
    await changeValue(editForm().querySelector('input'), '  Silk  ');
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
    await submitEdit();
    assert.equal(editForm(), null);
    assert.match(document.activeElement.getAttribute('aria-label'), /Edit Silk \(Wurmple\)/);
    const expected = { ...first, encounters: [{ ...target, pokemon: 'Wurmple', nickname: 'Silk' }, first.encounters[1]] };
    assert.deepEqual(storage.loadActiveRun(), expected);
    assert.deepEqual(storage.listRuns().find(item => item.id === second.id), second);
    assert.match(editRoute().textContent, /2 encounters/);
    assert.equal(editRoute().querySelector('[aria-label="Pokémon for Route 101"]'), null);
    const destination = status === 'Dead' ? 'Graveyard' : 'Box';
    await render(h(destination === 'Box' ? Box : Graveyard));
    assert.match(container.textContent, /Silk/);
    assert.match(container.textContent, /Wurmple/);
    await act(async () => root.unmount());
    root = undefined;
    await render(h(Tracker));
    assert.match(editRoute().textContent, /Silk/);
    assert.deepEqual(storage.loadActiveRun(), expected);
  });
}

test('edit rejects blank nicknames, supports Cancel/Escape, and retains species outside the pool', async () => {
  const first = { ...run('First'), encounters: [
    { id: 'target', routeId: 'route-101', pokemon: 'Mew', nickname: 'Old', status: 'Boxed' },
  ] };
  storage.saveRun(first);
  await render(h(Tracker));
  const edit = () => editRoute().querySelector('button[aria-label^="Edit "]');
  const before = localStorage.getItem('nuzzy_run_library');
  for (const cancel of ['Cancel', 'Escape']) {
    await click(edit());
    assert.equal(editForm().querySelector('select').value, 'Mew');
    await changeValue(editForm().querySelector('input'), '   ');
    assert.ok(editForm().querySelector('button[type="submit"]').disabled);
    await submitEdit();
    assert.ok(editForm());
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
    await changeValue(editForm().querySelector('input'), 'Draft');
    if (cancel === 'Cancel') {
      await click([...editForm().querySelectorAll('button')].find(button => button.textContent === 'Cancel'));
    } else {
      await act(async () => editForm().querySelector('input').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    }
    assert.equal(editForm(), null);
    assert.equal(document.activeElement, edit());
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  }
  await click(edit());
  assert.equal(editForm().querySelector('input').value, 'Old');
  await changeValue(editForm().querySelector('input'), 'New name');
  await submitEdit();
  assert.deepEqual(storage.loadActiveRun().encounters[0], { ...first.encounters[0], nickname: 'New name' });
});

test('switching runs discards encounter drafts even with shared encounter IDs', async () => {
  const encounter = { id: 'same', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Original', status: 'Team' };
  const first = { ...run('First'), encounters: [encounter] };
  const second = { ...run('Second'), encounters: [{ ...encounter, nickname: 'Second catch' }] };
  storage.saveRun(second);
  storage.saveRun(first);
  await render(h(Tracker));
  const before = storage.listRuns();
  await click(editRoute().querySelector('button[aria-label^="Edit "]'));
  await changeValue(editForm().querySelector('input'), 'Unsaved');
  await act(async () => storage.setActiveRun(second.id));
  assert.equal(editForm(), null);
  assert.match(editRoute().textContent, /Second catch/);
  await act(async () => storage.setActiveRun(first.id));
  assert.equal(editForm(), null);
  assert.deepEqual(storage.listRuns(), before);
});

test('failed encounter saves retain the draft and allow retry', async () => {
  const first = { ...run('First'), encounters: [
    { id: 'target', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Old', status: 'Boxed' },
  ] };
  storage.saveRun(first);
  await render(h(Tracker));
  await click(editRoute().querySelector('button[aria-label^="Edit "]'));
  await changeValue(editForm().querySelector('input'), 'Retry name');
  const prototype = dom.window.Storage.prototype;
  const original = prototype.setItem;
  prototype.setItem = function(key, value) {
    if (key === 'nuzzy_run_library') throw new Error('quota');
    return original.call(this, key, value);
  };
  try {
    await submitEdit();
    assert.match(editForm().querySelector('[role="alert"]').textContent, /Could not save/);
    assert.equal(editForm().querySelector('input').value, 'Retry name');
    assert.deepEqual(storage.loadActiveRun(), first);
  } finally {
    prototype.setItem = original;
  }
  await submitEdit();
  assert.equal(editForm(), null);
  assert.equal(storage.loadActiveRun().encounters[0].nickname, 'Retry name');
});

const sectionToggle = section => section.querySelector('h3 button');
const sectionContent = section => document.getElementById(sectionToggle(section).getAttribute('aria-controls'));

test('progression toggles retain route drafts, saved controls, counts, and boss tables without writing storage', async () => {
  storage.saveRun(run('Collapsible adventure'));
  await render(h(Tracker));
  const before = localStorage.getItem('nuzzy_run_library');
  const sections = [...container.querySelectorAll('section')].filter(section => section.querySelector('h3'));
  const starter = sections[0];
  const boss = sections.find(section => section.querySelector('table'));
  for (const section of sections) {
    assert.equal(sectionToggle(section).getAttribute('aria-expanded'), 'true');
    assert.equal(sectionToggle(section).type, 'button');
    assert.equal(sectionToggle(section).tabIndex, 0);
    assert.equal(sectionContent(section).hidden, false);
  }
  assert.equal(new Set(sections.map(section => sectionContent(section).id)).size, sections.length);
  await changeValue(starter.querySelector('input'), 'Leaf');
  sectionToggle(starter).focus();
  await click(sectionToggle(starter));
  assert.equal(sectionToggle(starter).getAttribute('aria-expanded'), 'false');
  assert.equal(sectionContent(starter).hidden, true);
  assert.equal(document.activeElement, sectionToggle(starter));
  assert.match(starter.querySelector('h3').textContent, /Starter/);
  assert.match(starter.textContent, /0 encounters/);
  assert.equal(sectionToggle(boss).getAttribute('aria-expanded'), 'true');
  await click(sectionToggle(boss));
  assert.equal(sectionContent(boss).hidden, true);
  assert.ok(boss.querySelector('h3').textContent.trim());
  assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  await click(sectionToggle(starter));
  assert.equal(starter.querySelector('input').value, 'Leaf');
  await click([...starter.querySelectorAll('button')].find(button => button.textContent === 'Log'));
  const saved = storage.loadActiveRun();
  await click(sectionToggle(starter));
  assert.match(starter.textContent, /1 encounter\b/);
  assert.equal(sectionContent(starter).hidden, true);
  assert.deepEqual(storage.loadActiveRun(), saved);
  await click(sectionToggle(starter));
  assert.ok(starter.querySelector('[aria-label="Status for Leaf"]'));
  await click(starter.querySelector('[aria-label^="Delete Leaf"]'));
  await click([...starter.querySelectorAll('button')].find(button => button.textContent === 'Confirm delete'));
  assert.match(starter.textContent, /0 encounters/);
  assert.ok(starter.querySelector('input'));
  await click(sectionToggle(boss));
  assert.equal(sectionContent(boss).hidden, false);
  assert.ok(boss.querySelector('tbody tr'));
});

test('progression expansion and drafts reset on run switches and remounts, including shared boss IDs', async () => {
  const first = run('First');
  const second = run('Second');
  storage.saveRun(second);
  storage.saveRun(first);
  await render(h(Tracker));
  const starter = () => container.querySelector('h3').closest('section');
  const boss = () => [...container.querySelectorAll('section')].find(section => section.querySelector('table'));
  await changeValue(starter().querySelector('input'), 'Abandoned');
  await click(sectionToggle(starter()));
  await click(sectionToggle(boss()));
  await act(async () => storage.setActiveRun(second.id));
  assert.equal(sectionContent(starter()).hidden, false);
  assert.equal(sectionContent(boss()).hidden, false);
  assert.equal(starter().querySelector('input').value, '');
  await act(async () => storage.setActiveRun(first.id));
  assert.equal(sectionContent(starter()).hidden, false);
  assert.equal(sectionContent(boss()).hidden, false);
  assert.equal(starter().querySelector('input').value, '');
  await click(sectionToggle(starter()));
  await act(async () => root.unmount());
  root = undefined;
  await render(h(Tracker));
  assert.equal(sectionContent(starter()).hidden, false);
  assert.deepEqual(storage.loadActiveRun(), first);
  assert.deepEqual(storage.listRuns().find(item => item.id === second.id), second);
});

test('run picker exposes its disclosure, Escape restores focus, and selection persists', async () => {
  const first = run('Keyboard first');
  const second = run('Keyboard second');
  storage.saveRun(first);
  storage.saveRun(second);
  await render(h('div', null, h(Navbar), h(Tracker)));
  const trigger = container.querySelector('[aria-label="Load Run"]');
  const before = localStorage.getItem('nuzzy_run_library');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  trigger.focus();
  await click(trigger);
  const picker = document.getElementById(trigger.getAttribute('aria-controls'));
  assert.ok(picker);
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  const pick = [...picker.querySelectorAll('button')].find(button => button.textContent.includes(first.name));
  pick.focus();
  await act(async () => pick.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(document.getElementById(picker.id), null);
  assert.equal(document.activeElement, trigger);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  await click(trigger);
  await click([...document.getElementById(picker.id).querySelectorAll('button')].find(button => button.textContent.includes(first.name)));
  assert.equal(document.activeElement, trigger);
  assert.equal(storage.loadActiveRun().id, first.id);
  assert.equal(container.querySelector('h1').textContent, first.name);
  assert.equal(container.querySelector('[aria-current="page"]').textContent, 'Tracker');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  await click(trigger);
  await act(async () => document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })));
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
});

test('empty run picker closes with Escape from its trigger', async () => {
  await render(h(Navbar));
  const trigger = container.querySelector('[aria-label="Load Run"]');
  await click(trigger);
  assert.match(container.textContent, /No saved runs/);
  await act(async () => trigger.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, trigger);
  assert.equal(localStorage.getItem('nuzzy_run_library'), null);
});

test('tracker has associated unique route labels and supports nickname Enter logging', async () => {
  storage.saveRun(run('Keyboard logging'));
  await render(h(Tracker));
  assert.equal(container.querySelectorAll('h1').length, 1);
  assert.deepEqual([...container.querySelectorAll('h2')].map(h2 => h2.textContent), ['Run analytics', 'Progression']);
  const progression = [...container.querySelectorAll('h2')].find(h2 => h2.textContent === 'Progression').parentElement;
  for (const section of progression.querySelectorAll('section')) assert.ok(section.querySelector('h3'));
  const ids = [...container.querySelectorAll('[id]')].map(element => element.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const label of container.querySelectorAll('label')) {
    assert.ok(label.control, `Unassociated ${label.textContent} label`);
    assert.ok(label.control.labels.length);
  }
  const starter = progression.querySelector('section');
  const species = starter.querySelector('select');
  const nickname = starter.querySelector('input');
  const status = starter.querySelectorAll('select')[1];
  assert.equal(species.getAttribute('aria-label'), 'Pokémon for Starter');
  assert.equal(nickname.getAttribute('aria-label'), 'Nickname for Starter');
  assert.equal(status.getAttribute('aria-label'), 'Initial status for Starter');
  await changeValue(species, 'Torchic');
  await changeValue(status, 'Boxed');
  await changeValue(nickname, 'Ember');
  nickname.focus();
  await act(async () => nickname.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  assert.equal(document.activeElement, starter.querySelector('h3'));
  assert.equal(starter.querySelector('input'), null);
  assert.equal(storage.loadActiveRun().encounters[0].pokemon, 'Torchic');
  assert.equal(storage.loadActiveRun().encounters[0].nickname, 'Ember');
  assert.equal(storage.loadActiveRun().encounters[0].status, 'Boxed');
  assert.equal(starter.querySelector('select').getAttribute('aria-label'), 'Status for Ember');
});

test('Tracker analytics updates on status, deletion, switching and remount without writing on render', async () => {
  const first = run('Analytics adventure');
  first.encounters = [
    { id: 'a', routeId: 'r1', pokemon: 'Abra', nickname: 'A', status: 'Team' },
    { id: 'z', routeId: 'r2', pokemon: 'Zubat', nickname: 'Z', status: 'Dead' },
  ];
  const second = run('Empty adventure');
  storage.saveRun(second);
  storage.saveRun(first);
  const before = localStorage.getItem('nuzzy_run_library');
  await render(h(Tracker));
  const analytics = () => [...container.querySelectorAll('section')].find(section => section.querySelector('h2')?.textContent === 'Run analytics');
  assert.match(analytics().textContent, /50%/);
  assert.match(analytics().textContent, /Tied: Abra, Zubat \(1 each\)/);
  assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  await act(async () => storage.saveRun({ ...first, encounters: first.encounters.map(e => ({ ...e, status: 'Dead' })) }));
  assert.match(analytics().textContent, /100%/);
  await act(async () => storage.saveRun({ ...first, encounters: [first.encounters[0]] }));
  assert.match(analytics().textContent, /0%/);
  assert.match(analytics().textContent, /Abra \(1 each\)/);
  assert.doesNotMatch(analytics().textContent, /Zubat|Tied:/);
  await act(async () => root.unmount());
  root = undefined;
  await render(h(Tracker));
  assert.match(analytics().textContent, /Abra \(1 each\)/);
  await act(async () => storage.setActiveRun(second.id));
  assert.match(analytics().textContent, /Not available — no encounters/);
  assert.match(analytics().textContent, /No encounters yet/);
});

for (const activeRunId of [null, 'missing-run']) {
  test(`Landing resumes a selected save in Tracker with active ID ${activeRunId}`, async () => {
    const first = { ...run('Older adventure'), gameTitle: 'Pokémon Emerald', createdAt: '2026-01-01T00:00:00.000Z', encounters: [
      { id: 'saved-catch', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Team' },
    ] };
    const second = { ...run('Newer adventure'), createdAt: '2026-02-01T00:00:00.000Z' };
    localStorage.setItem('nuzzy_run_library', JSON.stringify({
      schemaVersion: 2, runs: [first, second], activeRunId,
    }));
    const before = localStorage.getItem('nuzzy_run_library');
    await render(h(Routes, null,
      h(Route, { path: '/', element: h(Landing) }),
      h(Route, { path: '/tracker', element: h(Tracker) }),
    ));
    assert.match(container.textContent, /Resume a saved run/);
    assert.doesNotMatch(container.textContent, /navbar|Load Run/);
    assert.ok(container.querySelector('a[href="/new-run"]'));
    const links = [...container.querySelectorAll('a[href="/tracker"]')];
    assert.equal(links.length, 2);
    assert.match(links[0].textContent, /Newer adventure/);
    assert.match(links[0].textContent, /emerald/);
    assert.match(links[1].textContent, /Older adventure/);
    assert.match(links[1].textContent, /Pokémon Emerald/);
    assert.ok(links[1].textContent.includes(new Date(first.createdAt).toLocaleDateString()));
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
    links[1].focus();
    assert.equal(document.activeElement, links[1]);
    await click(links[1]);
    assert.match(container.querySelector('h1').textContent, /Older adventure/);
    assert.match(container.textContent, /Pup/);
    assert.deepEqual(storage.loadActiveRun(), first);
    assert.deepEqual(storage.listRuns(), [first, second]);
    await act(async () => root.unmount());
    root = undefined;
    await render(h(Landing));
    assert.equal(container.querySelector('a[href="/tracker"]').textContent, 'Continue Older adventure');
    assert.doesNotMatch(container.textContent, /Resume a saved run/);
  });
}

test('Landing offers new-run creation without writing an empty library', async () => {
  await render(h(Landing));
  assert.ok(container.querySelector('a[href="/new-run"]'));
  assert.equal(container.querySelector('a[href="/tracker"]'), null);
  assert.doesNotMatch(container.textContent, /Resume a saved run|navbar|Load Run/);
  assert.equal(localStorage.getItem('nuzzy_run_library'), null);
});

for (const trigger of ['click', 'Enter']) {
  test(`NewRun preserves saves and input after ${trigger} fails, then creates one run on retry`, async () => {
    const first = { ...run('First adventure'), encounters: [
      { id: 'catch', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Boxed' },
    ] };
    const second = run('Second adventure');
    storage.saveRun(first);
    storage.saveRun(second);
    storage.setActiveRun(first.id);
    localStorage.setItem('nuzzy:poke-sprites:v2', 'keep cache');
    const before = { ...localStorage };
    await render(h(Routes, null,
      h(Route, { path: '/', element: h(NewRun) }),
      h(Route, { path: '/tracker', element: h(Tracker) }),
    ));
    const name = container.querySelector('#run-name');
    const game = container.querySelector('#game');
    const begin = [...container.querySelectorAll('button')].find(b => b.textContent === 'Begin run');
    assert.equal(begin.disabled, true);
    assert.equal(container.querySelector('[role="alert"]'), null);
    await changeValue(name, '  Retry adventure 🐾  ');
    await changeValue(game, 'diamond');
    const start = async method => {
      if (method === 'click') await click(begin);
      else await act(async () => name.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    };
    const prototype = dom.window.Storage.prototype;
    const original = prototype.setItem;
    prototype.setItem = function(key, value) {
      if (key === 'nuzzy_run_library') {
        throw new dom.window.DOMException('Storage unavailable', trigger === 'click' ? 'QuotaExceededError' : 'SecurityError');
      }
      return original.call(this, key, value);
    };
    try {
      // Repeated failed attempts must not create phantom runs or lose the draft.
      for (let attempt = 0; attempt < 2; attempt++) {
        await start(trigger);
        assert.match(container.querySelector('[role="alert"]').textContent, /Could not save your run.*Try Begin run again/);
        assert.equal(container.querySelector('h1').textContent, 'Start a new run');
        assert.equal(name.value, '  Retry adventure 🐾  ');
        assert.equal(game.value, 'diamond');
        assert.equal(begin.disabled, false);
        assert.deepEqual({ ...localStorage }, before);
        assert.deepEqual(storage.loadActiveRun(), first);
        assert.deepEqual(storage.listRuns(), [first, second]);
      }
    } finally {
      prototype.setItem = original;
    }
    await start(trigger === 'click' ? 'Enter' : 'click');
    assert.equal(container.querySelector('[role="alert"]'), null);
    assert.match(container.querySelector('h1').textContent, /Retry adventure 🐾/);
    const created = storage.loadActiveRun();
    assert.equal(created.name, 'Retry adventure 🐾');
    assert.equal(created.gameId, 'diamond');
    assert.equal(created.gameTitle, 'Pokémon Diamond');
    assert.deepEqual(created.encounters, []);
    assert.deepEqual(storage.listRuns(), [first, second, created]);
    assert.equal(localStorage.getItem('nuzzy:poke-sprites:v2'), 'keep cache');
    await act(async () => root.unmount());
    root = undefined;
    await render(h(NewRun));
    assert.equal(container.querySelector('[role="alert"]'), null);
    assert.deepEqual(storage.loadActiveRun(), created);
  });
}

test('sprite remount retries a temporary outage and then reuses its successful URL', async () => {
  let calls = 0;
  const species = 'Sprite outage recovery';
  globalThis.fetch = async () => { calls++; throw new Error('offline'); };
  await render(h(Sprite, { species }));
  assert.equal(container.textContent, '?');
  assert.equal(calls, 1); // StrictMode shares the in-flight request.
  await render(null);
  globalThis.fetch = async () => {
    calls++;
    return { ok: true, json: async () => ({ sprites: { front_default: '/recovery.png' } }) };
  };
  await render(h(Sprite, { species }));
  assert.equal(container.querySelector('img').getAttribute('src'), '/recovery.png');
  assert.equal(calls, 2);
  await render(null);
  await render(h(Sprite, { species }));
  assert.equal(container.querySelector('img').getAttribute('src'), '/recovery.png');
  assert.equal(calls, 2);
});

const navButton = (text) => [...container.querySelectorAll('nav button')].find(button => button.textContent === text);
const renameInput = () => container.querySelector('nav input');
async function submitRename() {
  await act(async () => container.querySelector('nav form').dispatchEvent(
    new dom.window.Event('submit', { bubbles: true, cancelable: true }),
  ));
}

test('renaming the active run updates every heading, menu and persisted save without changing other data', async () => {
  const first = { ...run('First adventure'), encounters: [
    { id: 'catch', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Boxed' },
  ] };
  const second = run('Second adventure');
  storage.saveRun(second);
  storage.saveRun(first);
  await render(h('div', null, h(Navbar), h(Tracker), h(Box), h(Graveyard)));
  await click(container.querySelector('[aria-label="Load Run"]'));
  await click(navButton('Rename active run'));
  assert.equal(renameInput().value, first.name);
  assert.equal(document.activeElement, renameInput());
  assert.equal(container.querySelector('nav label').htmlFor, renameInput().id);
  await changeValue(renameInput(), '  Hoenn survivors  ');
  await submitRename();
  assert.equal(renameInput(), null);
  assert.equal(document.activeElement, navButton('Rename active run'));
  assert.deepEqual(storage.loadActiveRun(), { ...first, name: 'Hoenn survivors' });
  assert.deepEqual(storage.listRuns().find(item => item.id === second.id), second);
  assert.deepEqual([...container.querySelectorAll('h1')].map(heading => heading.textContent),
    ['Hoenn survivors', 'Hoenn survivors', 'Hoenn survivors']);
  const toggle = container.querySelector('[aria-label="Load Run"]');
  assert.match(toggle.textContent, /Hoenn survivors/);
  assert.match(container.querySelector('nav ul').textContent, /Hoenn survivors/);
  assert.doesNotMatch(container.querySelector('nav').textContent, /First adventure/);
  await act(async () => root.unmount());
  root = undefined;
  await render(h('div', null, h(Navbar), h(Graveyard)));
  assert.equal(container.querySelector('h1').textContent, 'Hoenn survivors');
  assert.deepEqual(storage.loadActiveRun(), { ...first, name: 'Hoenn survivors' });
});

test('blank names are rejected and Cancel, Escape and closing the menu discard drafts', async () => {
  storage.saveRun(run('Keep this name'));
  await render(h(Navbar));
  const before = localStorage.getItem('nuzzy_run_library');
  const toggle = () => container.querySelector('[aria-label="Load Run"]');
  await click(toggle());
  for (const blank of ['', '   ']) {
    if (!renameInput()) await click(navButton('Rename active run'));
    await changeValue(renameInput(), blank);
    await submitRename();
    assert.match(container.querySelector('[role="alert"]').textContent, /Enter a run name/);
    assert.equal(renameInput().getAttribute('aria-invalid'), 'true');
    assert.equal(renameInput().getAttribute('aria-describedby'), container.querySelector('[role="alert"]').id);
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  }
  await click(navButton('Cancel'));
  assert.equal(document.activeElement, navButton('Rename active run'));
  await click(navButton('Rename active run'));
  assert.equal(renameInput().value, 'Keep this name');
  await changeValue(renameInput(), 'Discard with Escape');
  await act(async () => renameInput().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(renameInput(), null);
  assert.equal(document.activeElement, navButton('Rename active run'));
  await click(navButton('Rename active run'));
  await changeValue(renameInput(), 'Discard by closing');
  await click(toggle());
  await click(toggle());
  await click(navButton('Rename active run'));
  assert.equal(renameInput().value, 'Keep this name');
  assert.equal(localStorage.getItem('nuzzy_run_library'), before);
});

test('switching or deleting the active run clears its rename draft; no-active state has no rename action', async () => {
  const first = run('First');
  const second = run('Second');
  storage.saveRun(second);
  storage.saveRun(first);
  await render(h(Navbar));
  await click(container.querySelector('[aria-label="Load Run"]'));
  await click(navButton('Rename active run'));
  await changeValue(renameInput(), 'Abandoned draft');
  await act(async () => storage.setActiveRun(second.id));
  assert.equal(renameInput(), null);
  await click(navButton('Rename active run'));
  assert.equal(renameInput().value, 'Second');
  await changeValue(renameInput(), 'Renamed second');
  await submitRename();
  assert.deepEqual(storage.listRuns().find(item => item.id === first.id), first);
  assert.deepEqual(storage.loadActiveRun(), { ...second, name: 'Renamed second' });
  await click(navButton('Rename active run'));
  await act(async () => { storage.deleteRun(first.id); storage.deleteRun(second.id); });
  assert.equal(renameInput(), null);
  assert.equal(navButton('Rename active run'), undefined);
  assert.equal(storage.loadActiveRun(), null);
});

function menuToggle() {
  return container.querySelector('[aria-label="Load Run"]');
}
function savedRunRow(index) {
  return container.querySelectorAll('nav li')[index];
}
function rowButton(row, label) {
  return [...row.querySelectorAll('button')].find(button => button.textContent === label);
}

test('run deletion requires named confirmation; Cancel, Escape, and menu dismissal preserve storage', async () => {
  const first = run('Hoenn survivors');
  storage.saveRun(first);
  await render(h(Navbar));
  const before = localStorage.getItem('nuzzy_run_library');
  await click(menuToggle());
  await click(rowButton(savedRunRow(0), 'Delete'));
  const confirmation = () => container.querySelector('[role="group"]');
  assert.match(confirmation().getAttribute('aria-label'), /Hoenn survivors/);
  assert.match(confirmation().textContent, /Delete “Hoenn survivors” and all its encounters\? This cannot be undone/);
  assert.equal(document.activeElement.textContent, 'Cancel');
  assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  await click(rowButton(savedRunRow(0), 'Cancel'));
  assert.equal(confirmation(), null);
  assert.equal(document.activeElement, rowButton(savedRunRow(0), 'Delete'));
  await click(rowButton(savedRunRow(0), 'Delete'));
  await act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(confirmation(), null);
  assert.equal(menuToggle().getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement, rowButton(savedRunRow(0), 'Delete'));
  await click(rowButton(savedRunRow(0), 'Delete'));
  await click(menuToggle());
  await click(menuToggle());
  assert.equal(confirmation(), null);
  await click(rowButton(savedRunRow(0), 'Delete'));
  await act(async () => document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })));
  assert.equal(menuToggle().getAttribute('aria-expanded'), 'false');
  await click(menuToggle());
  assert.equal(confirmation(), null);
  await act(async () => menuToggle().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(menuToggle().getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, menuToggle());
  assert.equal(localStorage.getItem('nuzzy_run_library'), before);
});

for (const Page of [Tracker, Box, Graveyard]) {
  test(`deleting active run updates ${Page.name}, preserves other save, and persists empty library`, async () => {
    const survivor = { ...run('Surviving adventure'), createdAt: '2026-01-01T00:00:00.000Z', encounters: [
      { id: 'survivor', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Dead' },
    ] };
    const target = { ...run('Remove adventure'), createdAt: '2026-02-01T00:00:00.000Z', encounters: [
      { id: 'target', routeId: 'route-101', pokemon: 'Zigzagoon', nickname: 'Zig', status: 'Team' },
    ] };
    storage.saveRun(survivor);
    storage.saveRun(target);
    await render(h('div', null, h(Navbar), h(Page)));
    await click(menuToggle());
    await click(rowButton(savedRunRow(0), 'Delete'));
    await click(rowButton(savedRunRow(0), 'Confirm delete'));
    assert.deepEqual(storage.listRuns(), [survivor]);
    assert.deepEqual(storage.loadActiveRun(), survivor);
    assert.match(container.querySelector('h1').textContent, /Surviving adventure/);
    assert.match(menuToggle().textContent, /Surviving adventure/);
    assert.doesNotMatch(container.textContent, /Remove adventure/);
    assert.equal(document.activeElement, menuToggle());
    assert.equal(container.querySelectorAll('nav li').length, 1);
    await act(async () => root.unmount());
    root = undefined;
    await render(h('div', null, h(Navbar), h(Page)));
    assert.match(container.querySelector('h1').textContent, /Surviving adventure/);
    await click(menuToggle());
    await click(rowButton(savedRunRow(0), 'Delete'));
    await click(rowButton(savedRunRow(0), 'Confirm delete'));
    assert.deepEqual(storage.listRuns(), []);
    assert.equal(storage.loadActiveRun(), null);
    assert.match(menuToggle().textContent, /No active run/);
    assert.match(container.textContent, /No saved runs\./);
    assert.match(container.textContent, /No active run found/);
    assert.ok(container.querySelector('a[href="/new-run"]'));
    assert.equal(document.activeElement, menuToggle());
    await act(async () => root.unmount());
    root = undefined;
    await render(h('div', null, h(Navbar), h(Page)));
    assert.equal(storage.loadActiveRun(), null);
    assert.match(container.textContent, /No saved runs yet/);
  });
}

for (const active of ['first', null, 'missing']) {
  test(`deleting an inactive same-name run uses its ID and preserves active selection ${active}`, async () => {
    const first = { ...run('Twin'), id: 'first', createdAt: '2026-02-01T00:00:00.000Z' };
    const second = { ...run('Twin'), id: 'second', createdAt: '2026-01-01T00:00:00.000Z' };
    localStorage.setItem('nuzzy_run_library', JSON.stringify({ schemaVersion: 2, runs: [first, second], activeRunId: active }));
    await render(h(Navbar));
    await click(menuToggle());
    await click(rowButton(savedRunRow(1), 'Delete'));
    await click(rowButton(savedRunRow(1), 'Confirm delete'));
    assert.deepEqual(storage.listRuns(), [first]);
    assert.equal(JSON.parse(localStorage.getItem('nuzzy_run_library')).activeRunId, active);
    assert.equal(storage.loadActiveRun()?.id ?? null, active === 'first' ? 'first' : null);
  });
}

test('failed run deletion keeps the save and confirmation available for retry', async () => {
  const first = run('Keep on failure');
  storage.saveRun(first);
  await render(h(Navbar));
  await click(menuToggle());
  await click(rowButton(savedRunRow(0), 'Delete'));
  const prototype = dom.window.Storage.prototype;
  const original = prototype.setItem;
  const before = localStorage.getItem('nuzzy_run_library');
  try {
    prototype.setItem = () => { throw new Error('Storage unavailable'); };
    await click(rowButton(savedRunRow(0), 'Confirm delete'));
    assert.match(container.querySelector('[role="alert"]').textContent, /Could not delete this run/);
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
    assert.ok(container.querySelector('[role="group"]'));
  } finally {
    prototype.setItem = original;
  }
  await click(rowButton(savedRunRow(0), 'Confirm delete'));
  assert.deepEqual(storage.listRuns(), []);
  assert.equal(storage.loadActiveRun(), null);
});

const { default: LibraryRecovery } = await import('../src/components/LibraryRecovery.tsx');
const { default: App } = await import('../src/App.tsx');
const unreadableLibraries = ['', '{broken-json', 'null', '[]', '{"schemaVersion":3,"runs":[]}', '{"schemaVersion":2,"runs":{}}'];

for (const raw of unreadableLibraries) {
  test(`unreadable primary ${JSON.stringify(raw)} blocks all ordinary access/writes and legacy migration`, () => {
    localStorage.setItem('nuzzy_run_library', raw);
    localStorage.setItem('nuzzy_run', JSON.stringify(run('Legacy retained')));
    localStorage.setItem('unrelated-cache', 'keep me');
    const before = { ...localStorage };
    assert.equal(storage.getUnreadableLibrary(), raw);
    for (const action of [
      () => storage.listRuns(), () => storage.loadActiveRun(), () => storage.serializeRunLibrary(),
      () => storage.saveRun(run('Must not save')), () => storage.setActiveRun('any'),
      () => storage.deleteRun('any'), () => storage.updateActiveRun('any', current => ({ ...current, name: 'Changed' })),
    ]) {
      assert.throws(action, /could not be read/);
      assert.deepEqual({ ...localStorage }, before);
    }
  });
}

test('readable and absent libraries retain migration and normalization, reset only replaces primary', () => {
  assert.equal(storage.getUnreadableLibrary(), null);
  assert.deepEqual(storage.listRuns(), []);
  const legacy = run('Legacy');
  localStorage.setItem('nuzzy_run', JSON.stringify(legacy));
  assert.equal(storage.listRuns()[0].id, legacy.id);
  assert.equal(localStorage.getItem('nuzzy_run'), null);
  assert.equal(storage.getUnreadableLibrary(), null);
  localStorage.setItem('nuzzy_run_library', 'broken');
  localStorage.setItem('nuzzy_run', JSON.stringify(legacy));
  localStorage.setItem('cache', 'retained');
  storage.resetUnreadableLibrary('broken');
  assert.deepEqual(storage.listRuns(), []);
  assert.equal(storage.getUnreadableLibrary(), null);
  assert.equal(localStorage.getItem('cache'), 'retained');
  assert.equal(localStorage.getItem('nuzzy_run'), JSON.stringify(legacy));
  const fresh = run('Fresh');
  storage.saveRun(fresh);
  assert.equal(storage.loadActiveRun().id, fresh.id);
});

test('recovery raw download preserves exact text; cancel/Escape preserve all storage; confirmed reset recovers', async () => {
  const raw = ' \n{"schemaVersion":99,"message":"Pokémon 雪", "runs":[]}\n';
  localStorage.setItem('nuzzy_run_library', raw);
  localStorage.setItem('nuzzy_run', JSON.stringify(run('Legacy')));
  localStorage.setItem('cache', 'untouched');
  const before = { ...localStorage };
  await render(h(LibraryRecovery, null, h('p', null, 'Normal application')));
  assert.match(container.querySelector('[role="alert"]').textContent, /could not be read/);
  assert.doesNotMatch(container.textContent, /Normal application/);
  const button = label => [...container.querySelectorAll('button')].find(item => item.textContent === label);
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const originalClick = dom.window.HTMLAnchorElement.prototype.click;
  let blob, filename, revoked;
  URL.createObjectURL = value => { blob = value; return 'blob:raw'; };
  URL.revokeObjectURL = value => { revoked = value; };
  dom.window.HTMLAnchorElement.prototype.click = function () {
    filename = this.download;
    assert.equal(document.body.contains(this), true);
  };
  try {
    await click(button('Download raw recovery copy'));
    assert.equal(await blob.text(), raw);
    assert.equal(blob.type, 'text/plain;charset=utf-8');
    assert.match(filename, /^nuzzy-recovery-\d{4}-\d{2}-\d{2}\.txt$/);
    assert.equal(document.querySelector('a[download]'), null);
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(revoked, 'blob:raw');
    assert.deepEqual({ ...localStorage }, before);
    for (const escape of [false, true]) {
      await click(button('Reset run library…'));
      assert.equal(document.activeElement, button('Cancel'));
      if (escape) {
        await act(async () => button('Cancel').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      } else await click(button('Cancel'));
      assert.equal(document.activeElement, button('Reset run library…'));
      assert.equal(button('Confirm reset'), undefined);
      assert.deepEqual({ ...localStorage }, before);
    }
    await click(button('Reset run library…'));
    await click(button('Confirm reset'));
    assert.match(container.textContent, /Normal application/);
    assert.equal(localStorage.getItem('nuzzy_run'), before.nuzzy_run);
    assert.equal(localStorage.getItem('cache'), 'untouched');
    assert.deepEqual(storage.listRuns(), []);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    dom.window.HTMLAnchorElement.prototype.click = originalClick;
  }
});

test('recovery download/reset failures keep original data and allow retry; stale confirmation cannot reset', async () => {
  localStorage.setItem('nuzzy_run_library', 'broken');
  const originalCreate = URL.createObjectURL;
  const proto = dom.window.Storage.prototype;
  const originalSet = proto.setItem;
  const button = label => [...container.querySelectorAll('button')].find(item => item.textContent === label);
  await render(h(LibraryRecovery, null, h('p', null, 'Recovered')));
  try {
    URL.createObjectURL = () => { throw new Error('Unavailable'); };
    await click(button('Download raw recovery copy'));
    assert.match(container.textContent, /Could not start the recovery download/);
    await click(button('Reset run library…'));
    proto.setItem = () => { throw new Error('Quota'); };
    await click(button('Confirm reset'));
    assert.match(container.textContent, /Could not reset the library/);
    assert.equal(localStorage.getItem('nuzzy_run_library'), 'broken');
    proto.setItem = originalSet;
    localStorage.setItem('nuzzy_run_library', 'new unreadable data');
    await click(button('Confirm reset'));
    assert.equal(localStorage.getItem('nuzzy_run_library'), 'new unreadable data');
    assert.throws(() => storage.resetUnreadableLibrary('broken'), /changed/);
    await act(async () => window.dispatchEvent(new dom.window.StorageEvent('storage', { key: 'nuzzy_run_library' })));
    assert.equal(button('Confirm reset'), undefined);
    await click(button('Reset run library…'));
    await click(button('Confirm reset'));
    assert.match(container.textContent, /Recovered/);
  } finally {
    URL.createObjectURL = originalCreate;
    proto.setItem = originalSet;
  }
});

for (const path of ['/', '/new-run', '/tracker', '/box', '/graveyard']) {
  test(`app recovery prevents normal page rendering at ${path} and responds to cross-tab changes`, async () => {
    localStorage.setItem('nuzzy_run_library', '{broken');
    window.history.replaceState(null, '', path);
    root = createRoot(container);
    await act(async () => root.render(h(StrictMode, null, h(App))));
    assert.equal(container.querySelector('h1').textContent, 'Recover saved run data');
    assert.equal(container.querySelector('input'), null);
    assert.equal(container.querySelector('[aria-label="Load Run"]'), null);
    assert.equal(localStorage.getItem('nuzzy_run_library'), '{broken');
    await act(async () => {
      localStorage.setItem('nuzzy_run_library', '{"schemaVersion":2,"runs":[],"activeRunId":null}');
      window.dispatchEvent(new dom.window.StorageEvent('storage', { key: 'nuzzy_run_library' }));
    });
    assert.doesNotMatch(container.textContent, /Recover saved run data/);
    await act(async () => {
      localStorage.setItem('nuzzy_run_library', '{broken again');
      window.dispatchEvent(new dom.window.StorageEvent('storage', { key: 'nuzzy_run_library' }));
    });
    assert.equal(container.querySelector('h1').textContent, 'Recover saved run data');
  });
}

function deathButton() { return container.querySelector('button[aria-label^="Death note for"]'); }
async function setNote(value) {
  const input = container.querySelector('textarea');
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}
async function saveNote() {
  await act(async () => container.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
}
function deathRun(name, details = {}) {
  return { ...run(name), encounters: [
    { id: 'same-id', routeId: 'route-101', pokemon: 'Poochyena', nickname: 'Pup', status: 'Dead', ...details },
    { id: 'other', routeId: 'route-102', pokemon: 'Wurmple', nickname: 'Silk', status: 'Boxed' },
  ] };
}

test('death details survive library loading, export, legacy migration, and malformed optional fields', () => {
  const saved = deathRun('Notes', { deathNote: 'Last stand 🐾\nCritical hit', diedAt: '2026-12-01T10:00:00.000Z' });
  storage.saveRun(saved);
  assert.deepEqual(storage.loadActiveRun().encounters, saved.encounters);
  assert.deepEqual(JSON.parse(storage.serializeRunLibrary()).runs[0].encounters, saved.encounters);
  localStorage.clear();
  const legacy = { ...saved, encounters: [{ ...saved.encounters[0], routeId: undefined, location: 'Route 101' }] };
  localStorage.setItem('nuzzy_run', JSON.stringify(legacy));
  assert.deepEqual(storage.loadActiveRun().encounters, [saved.encounters[0]]);
  assert.equal(localStorage.getItem('nuzzy_run'), null);
  const invalid = deathRun('Invalid', { deathNote: 5, diedAt: 'not-a-date' });
  storage.saveRun(invalid);
  const loaded = storage.loadActiveRun().encounters[0];
  assert.equal(loaded.deathNote, undefined);
  assert.equal(loaded.diedAt, undefined);
  storage.saveRun(deathRun('Old'));
  assert.equal(storage.loadActiveRun().encounters[0].diedAt, undefined);
});

test('Graveyard saves, edits and removes notes with focus return and persistent death dates', async () => {
  const other = deathRun('Other', { deathNote: 'Keep me' });
  storage.saveRun(other);
  const saved = deathRun('Current', { diedAt: '2026-12-01T10:00:00.000Z' });
  storage.saveRun(saved);
  await render(h(Graveyard));
  const before = localStorage.getItem('nuzzy_run_library');
  assert.equal(container.querySelector('time').dateTime, saved.encounters[0].diedAt);
  await click(deathButton());
  assert.equal(document.activeElement, container.querySelector('textarea'));
  const textarea = container.querySelector('textarea');
  assert.equal(container.querySelector('label').htmlFor, textarea.id);
  await setNote('  Critical hit 🐾\nRoxanne  ');
  await saveNote();
  assert.equal(container.querySelector('form'), null);
  assert.equal(document.activeElement, deathButton());
  assert.notEqual(localStorage.getItem('nuzzy_run_library'), before);
  assert.deepEqual(storage.loadActiveRun().encounters[0], { ...saved.encounters[0], deathNote: 'Critical hit 🐾\nRoxanne' });
  assert.deepEqual(storage.listRuns().find(item => item.id === other.id).encounters, other.encounters);
  assert.deepEqual(storage.loadActiveRun().encounters[1], saved.encounters[1]);
  await act(async () => root.unmount()); root = undefined;
  await render(h(Graveyard));
  assert.match(container.textContent, /Critical hit 🐾/);
  await click(deathButton());
  assert.equal(container.querySelector('textarea').value, 'Critical hit 🐾\nRoxanne');
  await setNote('  '); await saveNote();
  assert.equal(storage.loadActiveRun().encounters[0].deathNote, undefined);
  assert.equal(storage.loadActiveRun().encounters[0].diedAt, saved.encounters[0].diedAt);
});

test('death note Cancel/Escape discard drafts; switching runs resets shared-ID editors', async () => {
  const first = deathRun('First'); const second = deathRun('Second', { deathNote: 'Second note' });
  storage.saveRun(second); storage.saveRun(first);
  await render(h(Graveyard));
  assert.match(container.textContent, /Death date unknown/);
  const before = localStorage.getItem('nuzzy_run_library');
  for (const method of ['cancel', 'escape']) {
    await click(deathButton()); await setNote('Discard');
    if (method === 'cancel') await click([...container.querySelectorAll('button')].find(b => b.textContent === 'Cancel'));
    else await act(async () => container.querySelector('textarea').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(container.querySelector('form'), null);
    assert.equal(document.activeElement, deathButton());
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  }
  await click(deathButton()); await setNote('Stale draft');
  await act(async () => storage.setActiveRun(second.id));
  assert.equal(container.querySelector('textarea'), null);
  await click(deathButton());
  assert.equal(container.querySelector('textarea').value, 'Second note');
  assert.equal(storage.listRuns().find(r => r.id === first.id).encounters[0].deathNote, undefined);
});

test('failed death-note writes keep the draft for retry and never invent an old death date', async () => {
  storage.saveRun(deathRun('Retry'));
  await render(h(Graveyard));
  await click(deathButton()); await setNote('Remember Pup');
  const original = dom.window.Storage.prototype.setItem;
  const before = localStorage.getItem('nuzzy_run_library');
  try {
    dom.window.Storage.prototype.setItem = () => { throw new Error('Quota'); };
    await saveNote();
    assert.match(container.querySelector('[role="alert"]').textContent, /Could not save/);
    assert.equal(container.querySelector('textarea').value, 'Remember Pup');
    assert.equal(localStorage.getItem('nuzzy_run_library'), before);
  } finally { dom.window.Storage.prototype.setItem = original; }
  await saveNote();
  assert.equal(storage.loadActiveRun().encounters[0].deathNote, 'Remember Pup');
  assert.equal(storage.loadActiveRun().encounters[0].diedAt, undefined);
});

async function replaceLibraryFromAnotherTab(runs, activeRunId, key = 'nuzzy_run_library') {
  await act(async () => {
    if (key === null) localStorage.clear();
    else localStorage.setItem('nuzzy_run_library', JSON.stringify({ schemaVersion: 2, runs, activeRunId }));
    window.dispatchEvent(new dom.window.StorageEvent('storage', { key }));
  });
}
const menuNames = () => [...container.querySelectorAll('nav li > button:first-child span:first-child')].map(node => node.textContent);

for (const activeRunId of ['active', null]) {
  test(`open menu follows cross-tab create/rename/delete/clear with active selection ${activeRunId}`, async () => {
    const active = { ...run('Active'), id: 'active', createdAt: '2026-01-01T00:00:00Z' };
    const inactive = { ...run('Inactive'), createdAt: '2026-02-01T00:00:00Z' };
    const newest = { ...run('Added elsewhere'), createdAt: '2026-03-01T00:00:00Z' };
    await replaceLibraryFromAnotherTab([active, inactive], activeRunId);
    await render(h(Navbar));
    await click(menuToggle());
    assert.deepEqual(menuNames(), ['Inactive', 'Active']);
    const prototype = dom.window.Storage.prototype;
    const original = prototype.setItem;
    let writes = 0;
    prototype.setItem = function (...args) { writes++; return original.apply(this, args); };
    try {
      await replaceLibraryFromAnotherTab([active, { ...inactive, name: 'Renamed elsewhere' }, newest], activeRunId);
      assert.deepEqual(menuNames(), ['Added elsewhere', 'Renamed elsewhere', 'Active']);
      assert.equal(storage.loadActiveRun()?.id ?? null, activeRunId);
      assert.equal(menuToggle().getAttribute('aria-expanded'), 'true');
      assert.equal(writes, 1, 'refresh does not persist or loop');
      const stable = storage.getRunsSnapshot();
      assert.equal(storage.getRunsSnapshot(), stable);
      await act(async () => window.dispatchEvent(new dom.window.StorageEvent('storage', { key: 'nuzzy:poke-types:v1' })));
      assert.equal(storage.getRunsSnapshot(), stable);
      await replaceLibraryFromAnotherTab([active, newest], activeRunId);
      assert.deepEqual(menuNames(), ['Added elsewhere', 'Active']);
      assert.equal(writes, 2);
      await replaceLibraryFromAnotherTab([], null, null);
      assert.deepEqual(menuNames(), []);
      assert.match(container.textContent, /No saved runs\./);
      assert.match(menuToggle().textContent, /No active run/);
      assert.equal(localStorage.length, 0);
      assert.equal(writes, 2);
    } finally {
      prototype.setItem = original;
    }
  });
}

test('same-tab external writes update the open list; current saves remain selectable', async () => {
  const first = run('First');
  const second = run('Second');
  storage.saveRun(first);
  await render(h(Navbar));
  await click(menuToggle());
  await act(async () => storage.saveRun(second));
  assert.ok(menuNames().includes('Second'));
  await act(async () => storage.saveRun({ ...first, name: 'Changed locally' }));
  assert.ok(menuNames().includes('Changed locally'));
  await act(async () => storage.deleteRun(second.id));
  assert.deepEqual(menuNames(), ['Changed locally']);
  const third = run('Pick current save');
  await act(async () => storage.saveRun(third));
  await act(async () => storage.setActiveRun(first.id));
  const row = [...container.querySelectorAll('nav li')].find(node => node.textContent.includes(third.name));
  await click(row.querySelector('button'));
  assert.equal(storage.loadActiveRun().id, third.id);
  assert.equal(menuToggle().getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, menuToggle());
});

test('changed or removed deletion targets discard confirmation and restore focus without losing unrelated drafts', async () => {
  const active = run('Active draft owner');
  const target = run('Delete target');
  const unrelated = run('Unrelated');
  await replaceLibraryFromAnotherTab([active, target, unrelated], active.id);
  await render(h(Navbar));
  await click(menuToggle());
  await click(navButton('Rename active run'));
  await changeValue(renameInput(), '  Keep my draft 🐾  ');
  const targetRow = () => [...container.querySelectorAll('nav li')].find(node => node.querySelector('button span').textContent === target.name);
  await click(rowButton(targetRow(), 'Delete'));
  assert.equal(document.activeElement.textContent, 'Cancel');
  const originalCancel = document.activeElement;
  await replaceLibraryFromAnotherTab([active, target, { ...unrelated, name: 'Other change' }], active.id);
  assert.equal(document.activeElement, originalCancel);
  assert.ok(container.querySelector('[role="group"]'));
  assert.equal(renameInput().value, '  Keep my draft 🐾  ');
  await replaceLibraryFromAnotherTab([active, { ...target, name: 'New identity label' }, unrelated], active.id);
  assert.equal(container.querySelector('[role="group"]'), null);
  assert.equal(document.activeElement, menuToggle());
  assert.equal(renameInput().value, '  Keep my draft 🐾  ');
  assert.ok(menuNames().includes('New identity label'));
  assert.equal(storage.listRuns().length, 3);
  const changedRow = [...container.querySelectorAll('nav li')].find(node => node.textContent.includes('New identity label'));
  await click(rowButton(changedRow, 'Delete'));
  await replaceLibraryFromAnotherTab([active, unrelated], active.id);
  assert.equal(container.querySelector('[role="group"]'), null);
  assert.equal(document.activeElement, menuToggle());
  assert.equal(renameInput().value, '  Keep my draft 🐾  ');
  await click(navButton('Save name'));
  assert.equal(storage.loadActiveRun().name, 'Keep my draft 🐾');
  assert.deepEqual(storage.listRuns().map(item => item.id), [active.id, unrelated.id]);
});

test('library subscriptions clean up across StrictMode, menu toggles and navbar unmount', async () => {
  storage.saveRun(run('Subscribed'));
  const originalAdd = window.addEventListener;
  const originalRemove = window.removeEventListener;
  const listeners = new Set();
  window.addEventListener = function (type, listener, ...args) {
    if (type === 'storage') listeners.add(listener);
    return originalAdd.call(this, type, listener, ...args);
  };
  window.removeEventListener = function (type, listener, ...args) {
    if (type === 'storage') listeners.delete(listener);
    return originalRemove.call(this, type, listener, ...args);
  };
  try {
    await render(h(Navbar));
    const count = listeners.size;
    assert.ok(count > 0);
    for (let i = 0; i < 3; i++) await click(menuToggle());
    assert.equal(listeners.size, count);
    await act(async () => root.unmount());
    root = undefined;
    assert.equal(listeners.size, 0);
    await replaceLibraryFromAnotherTab([run('After unmount')], null);
    assert.equal(container.textContent, '');
  } finally {
    window.addEventListener = originalAdd;
    window.removeEventListener = originalRemove;
  }
});
