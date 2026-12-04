import assert from "node:assert/strict";
import test from "node:test";
import { addEncounter, changeEncounterStatus, deleteEncounter, editEncounter } from "../src/run/encounters.ts";

function encounter(id, status = "Team") {
  return { id, routeId: "route-101", pokemon: "Poochyena", nickname: id, status };
}

function runWithTeam(size) {
  return {
    id: "run", name: "Test", gameId: "emerald", schemaVersion: 1,
    createdAt: "2026-10-07T00:00:00Z",
    encounters: Array.from({ length: size }, (_, index) => encounter(`team-${index}`)),
  };
}

test("deletion matches the ID, preserves other records, and frees a Team slot", () => {
  const original = addEncounter(runWithTeam(6), encounter("reserve", "Boxed"));
  original.encounters[1] = { ...original.encounters[0], id: "team-1" };
  const updated = deleteEncounter(original, "team-0");
  assert.deepEqual(updated.encounters, original.encounters.slice(1));
  assert.strictEqual(updated.encounters[0], original.encounters[1]);
  assert.equal(original.encounters.length, 7);
  assert.equal(changeEncounterStatus(updated, "reserve", "Team").encounters.at(-1).status, "Team");
  assert.strictEqual(deleteEncounter(updated, "missing"), updated);
  assert.deepEqual(deleteEncounter({ ...original, encounters: [encounter("only")] }, "only").encounters, []);
});

test("logging the sixth member succeeds and the seventh is blocked", () => {
  const original = runWithTeam(5);
  const full = addEncounter(original, encounter("sixth"));
  assert.equal(full.encounters.length, 6);
  assert.equal(original.encounters.length, 5);
  assert.strictEqual(addEncounter(full, encounter("seventh")), full);
});

test("Boxed and Dead logs remain available with full or oversized teams", () => {
  for (const size of [6, 8]) {
    const run = runWithTeam(size);
    for (const status of ["Boxed", "Dead"]) {
      const updated = addEncounter(run, encounter("new", status));
      assert.equal(updated.encounters.length, size + 1);
      assert.equal(updated.encounters.at(-1).status, status);
    }
    assert.strictEqual(addEncounter(run, encounter("new")), run);
  }
});

test("Boxed and Dead encounters can join only when a Team slot is free", () => {
  for (const status of ["Boxed", "Dead"]) {
    for (const size of [5, 6, 8]) {
      const run = addEncounter(runWithTeam(size), encounter("reserve", status));
      const updated = changeEncounterStatus(run, "reserve", "Team");
      if (size === 5) {
        assert.equal(updated.encounters.at(-1).status, "Team");
      } else {
        assert.strictEqual(updated, run);
      }
    }
  }
});

test("moving or marking a Team member Dead frees a slot", () => {
  for (const status of ["Boxed", "Dead"]) {
    const run = addEncounter(runWithTeam(6), encounter("reserve", "Boxed"));
    const freed = changeEncounterStatus(run, "team-0", status);
    const updated = changeEncounterStatus(freed, "reserve", "Team");
    assert.equal(updated.encounters.find((item) => item.id === "team-0").status, status);
    assert.equal(updated.encounters.at(-1).status, "Team");
  }
});

test("oversized saves retain every member and can be corrected", () => {
  let run = runWithTeam(8);
  assert.strictEqual(changeEncounterStatus(run, "team-0", "Team"), run);
  run = changeEncounterStatus(run, "team-0", "Boxed");
  run = changeEncounterStatus(run, "team-1", "Dead");
  assert.equal(run.encounters.length, 8);
  assert.strictEqual(changeEncounterStatus(run, "team-0", "Team"), run);
  run = changeEncounterStatus(run, "team-2", "Boxed");
  run = changeEncounterStatus(run, "team-0", "Team");
  assert.equal(run.encounters.filter((item) => item.status === "Team").length, 6);
});


test("editing trims details, matches IDs, and preserves status, route and other records", () => {
  for (const status of ["Team", "Boxed", "Dead"]) {
    const original = { ...runWithTeam(6), encounters: [encounter("target", status), encounter("twin", status)] };
    const updated = editEncounter(original, "target", { pokemon: "  Wurmple ", nickname: "  Silk  " });
    assert.deepEqual(updated.encounters[0], { ...original.encounters[0], pokemon: "Wurmple", nickname: "Silk" });
    assert.strictEqual(updated.encounters[1], original.encounters[1]);
    assert.equal(original.encounters[0].pokemon, "Poochyena");
    assert.deepEqual({ ...updated, encounters: [] }, { ...original, encounters: [] });
    assert.strictEqual(editEncounter(updated, "missing", { pokemon: "Wurmple", nickname: "Silk" }), updated);
    assert.strictEqual(editEncounter(updated, "target", { pokemon: "Wurmple", nickname: " Silk " }), updated);
    for (const details of [{ pokemon: " ", nickname: "Silk" }, { pokemon: "Wurmple", nickname: " " }]) {
      assert.strictEqual(editEncounter(updated, "target", details), updated);
    }
  }
});

test('new deaths record timestamps; note edits preserve metadata and target only Dead IDs', async () => {
  const { editDeathNote } = await import('../src/run/encounters.ts');
  const original = runWithTeam(2);
  const before = Date.now();
  const dead = changeEncounterStatus(original, 'team-0', 'Dead');
  assert.ok(Date.parse(dead.encounters[0].diedAt) >= before);
  assert.equal(original.encounters[0].diedAt, undefined);
  assert.strictEqual(changeEncounterStatus(dead, 'team-0', 'Dead'), dead);
  const noted = editDeathNote(dead, 'team-0', '  Critical hit\nby Roxanne.  ');
  assert.deepEqual(noted.encounters[0], { ...dead.encounters[0], deathNote: 'Critical hit\nby Roxanne.' });
  assert.strictEqual(noted.encounters[1], original.encounters[1]);
  assert.strictEqual(editDeathNote(noted, 'team-1', 'Not dead'), noted);
  assert.strictEqual(editDeathNote(noted, 'missing', 'Missing'), noted);
  assert.strictEqual(editDeathNote(noted, 'team-0', ' Critical hit\nby Roxanne. '), noted);
  assert.equal(editDeathNote(noted, 'team-0', '  ').encounters[0].deathNote, undefined);
  const revived = changeEncounterStatus(noted, 'team-0', 'Boxed');
  assert.equal(revived.encounters[0].deathNote, noted.encounters[0].deathNote);
  assert.equal(revived.encounters[0].diedAt, noted.encounters[0].diedAt);
  const old = { ...original, encounters: [{ ...original.encounters[0], status: 'Dead' }] };
  assert.equal(editDeathNote(old, 'team-0', 'Unknown date').encounters[0].diedAt, undefined);
  const logged = addEncounter(original, encounter('logged-dead', 'Dead'));
  assert.ok(Number.isFinite(Date.parse(logged.encounters.at(-1).diedAt)));
  const redied = changeEncounterStatus({ ...revived, encounters: [{ ...revived.encounters[0], diedAt: '2000-01-01T00:00:00Z' }] }, 'team-0', 'Dead');
  assert.notEqual(redied.encounters[0].diedAt, '2000-01-01T00:00:00Z');
  assert.equal(redied.encounters[0].deathNote, noted.encounters[0].deathNote);
});
