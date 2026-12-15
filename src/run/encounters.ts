import type { Encounter, Run, Status } from "../types";

export const TEAM_LIMIT = 6;
export const TEAM_FULL_MESSAGE =
  "Team has six or more Pokémon. Move a Team member to the Box or mark it Dead to free a slot.";

export function isTeamFull(encounters: Encounter[]): boolean {
  return encounters.filter((encounter) => encounter.status === "Team").length >= TEAM_LIMIT;
}

export function addEncounter(run: Run, encounter: Encounter): Run {
  if (encounter.status === "Team" && isTeamFull(run.encounters)) return run;
  return { ...run, encounters: [...run.encounters,
    encounter.status === "Dead" && !encounter.diedAt
      ? { ...encounter, diedAt: new Date().toISOString() } : encounter] };
}

export function deleteEncounter(run: Run, encounterId: string): Run {
  const encounters = run.encounters.filter((item) => item.id !== encounterId);
  return encounters.length === run.encounters.length ? run : { ...run, encounters };
}

export function editEncounter(
  run: Run,
  encounterId: string,
  details: Pick<Encounter, "pokemon" | "nickname">,
): Run {
  const pokemon = details.pokemon.trim();
  const nickname = details.nickname.trim();
  const encounter = run.encounters.find((item) => item.id === encounterId);
  if (!encounter || !pokemon || !nickname) return run;
  if (encounter.pokemon === pokemon && encounter.nickname === nickname) return run;
  return {
    ...run,
    encounters: run.encounters.map((item) =>
      item.id === encounterId ? { ...item, pokemon, nickname } : item,
    ),
  };
}

export function changeEncounterStatus(
  run: Run,
  encounterId: string,
  status: Status,
): Run {
  const encounter = run.encounters.find((item) => item.id === encounterId);
  if (!encounter || encounter.status === status) return run;
  if (status === "Team" && isTeamFull(run.encounters)) return run;
  return {
    ...run,
    encounters: run.encounters.map((item) =>
      item.id === encounterId ? {
        ...item, status,
        ...(status === "Dead" ? { diedAt: new Date().toISOString() } : {}),
      } : item,
    ),
  };
}

export function editDeathNote(run: Run, encounterId: string, note: string): Run {
  const encounter = run.encounters.find((item) => item.id === encounterId);
  const deathNote = note.trim() || undefined;
  if (!encounter || encounter.status !== "Dead" || encounter.deathNote === deathNote) return run;
  return {
    ...run,
    encounters: run.encounters.map((item) =>
      item.id === encounterId ? { ...item, deathNote } : item,
    ),
  };
}
