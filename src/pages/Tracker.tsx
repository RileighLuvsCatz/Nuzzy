import { useId, useMemo, useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import { Link } from "react-router-dom";
import { getGamePack } from "../data/games";
import { useActiveRun } from "../run/useActiveRun";
import { addEncounter, changeEncounterStatus, deleteEncounter, editEncounter, isTeamFull } from "../run/encounters";
import type { BossDef, RouteDef } from "../types/game";
import type { Encounter, Status } from "../types";
import PokemonSprite from "../components/PokemonSprite";
import NoActiveRun from "../components/NoActiveRun";
import RunAnalytics from "../components/RunAnalytics";

const STATUS_COLORS: Record<Status, string> = {
  Team: "text-green-400",
  Dead: "text-red-400",
  Boxed: "text-yellow-400",
};

function routeMap(routes: RouteDef[]): Map<string, RouteDef> {
  return new Map(routes.map((r) => [r.id, r]));
}

function bossMap(bosses: BossDef[]): Map<string, BossDef> {
  return new Map(bosses.map((b) => [b.id, b]));
}

function ProgressionSection({ title, count, location, headingRef, children }: {
  title: string;
  count?: number;
  location?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(true);
  const contentId = useId();
  return (
    <section className="border border-gray-800 rounded-xl overflow-hidden bg-gray-900/50">
      <div className="px-4 py-3 bg-gray-900 border-b border-gray-800">
        <h3 ref={headingRef} tabIndex={-1} className="font-semibold text-white">
          <button type="button" aria-expanded={expanded} aria-controls={contentId}
            onClick={() => setExpanded(current => !current)}
            className="w-full flex items-center gap-2 text-left rounded focus-visible:outline-2 focus-visible:outline-red-400">
            <span aria-hidden="true" className={`shrink-0 border-l-6 border-l-gray-400 border-y-4 border-y-transparent transition-transform ${expanded ? "rotate-90" : ""}`} />
            {title}
          </button>
        </h3>
        {count !== undefined && (
          <span className="text-gray-500 text-sm">
            {count} encounter{count !== 1 ? "s" : ""}
          </span>
        )}
        {location && <p className="text-gray-400 text-sm">{location}</p>}
      </div>
      <div id={contentId} hidden={!expanded}>{children}</div>
    </section>
  );
}

function DeleteEncounterAction({ encounter, routeName, onDelete }: {
  encounter: Encounter;
  routeName: string;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();
  function cancel() {
    setConfirming(false);
    buttonRef.current?.focus();
  }
  return (
    <div className={confirming ? "w-full space-y-2" : "shrink-0"}
      onKeyDown={(event) => {
        if (confirming && event.key === "Escape") {
          event.stopPropagation();
          cancel();
        }
      }}>
      <button ref={buttonRef} type="button" onClick={() => setConfirming(true)}
        aria-label={`Delete ${encounter.nickname} (${encounter.pokemon})`}
        aria-expanded={confirming}
        className="px-2 py-1 text-sm text-red-400 rounded hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-red-400">
        Delete
      </button>
      {confirming && (
        <div role="group" aria-describedby={descriptionId} aria-label="Confirm encounter deletion"
          className="border border-red-800 rounded-lg p-3 space-y-2">
          <p id={descriptionId} className="text-sm text-gray-300 break-words">
            Delete {encounter.nickname} ({encounter.pokemon}) from {routeName}? This cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus onClick={cancel}
              className="px-3 py-1.5 text-sm text-white bg-gray-800 rounded hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-white">
              Cancel
            </button>
            <button type="button" onClick={onDelete}
              className="px-3 py-1.5 text-sm text-white bg-red-700 rounded hover:bg-red-600 focus-visible:outline-2 focus-visible:outline-white">
              Confirm delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function EditEncounterAction({ encounter, pool, onSave }: {
  encounter: Encounter;
  pool: string[];
  onSave: (details: Pick<Encounter, "pokemon" | "nickname">) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pokemon, setPokemon] = useState(encounter.pokemon);
  const [nickname, setNickname] = useState(encounter.nickname);
  const [error, setError] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const formId = useId();
  const speciesId = useId();
  const nicknameId = useId();
  const options = [...new Set([encounter.pokemon, ...pool])];

  function close() {
    setEditing(false);
    buttonRef.current?.focus();
  }

  return (
    <div className={editing ? "w-full space-y-2" : "shrink-0"}>
      <button ref={buttonRef} type="button" aria-expanded={editing} aria-controls={editing ? formId : undefined}
        aria-label={`Edit ${encounter.nickname} (${encounter.pokemon})`}
        onClick={() => {
          setPokemon(encounter.pokemon);
          setNickname(encounter.nickname);
          setError("");
          setEditing(true);
        }}
        className="px-2 py-1 text-sm text-red-400 rounded hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-red-400">
        Edit
      </button>
      {editing && (
        <form id={formId} aria-label={`Edit encounter ${encounter.nickname}`}
          className="border border-gray-700 rounded-lg p-3 flex flex-wrap items-end gap-3"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (!pokemon.trim() || !nickname.trim()) return;
            try {
              onSave({ pokemon, nickname });
              close();
            } catch {
              setError("Could not save this encounter. Please try again.");
            }
          }}>
          <div className="space-y-1 flex-1 min-w-[140px]">
            <label htmlFor={speciesId} className="block text-xs text-gray-400">Pokémon</label>
            <select id={speciesId} value={pokemon} autoFocus onChange={(event) => setPokemon(event.target.value)}
              className="w-full px-2 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm text-white focus-visible:outline-2 focus-visible:outline-red-400">
              {options.map((species) => <option key={species} value={species}>{species}</option>)}
            </select>
          </div>
          <div className="space-y-1 flex-1 min-w-[120px]">
            <label htmlFor={nicknameId} className="block text-xs text-gray-400">Nickname</label>
            <input id={nicknameId} value={nickname} required onChange={(event) => setNickname(event.target.value)}
              className="w-full px-2 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm text-white focus-visible:outline-2 focus-visible:outline-red-400" />
          </div>
          {!nickname.trim() && <p className="w-full text-sm text-red-400" role="status">Enter a nickname to save.</p>}
          {error && <p role="alert" className="w-full text-sm text-red-400">{error}</p>}
          <button type="submit" disabled={!pokemon.trim() || !nickname.trim()}
            className="px-3 py-1.5 text-sm text-white bg-red-700 rounded hover:bg-red-600 disabled:bg-gray-700 disabled:text-gray-500 focus-visible:outline-2 focus-visible:outline-white">Save changes</button>
          <button type="button" onClick={close}
            className="px-3 py-1.5 text-sm text-white bg-gray-800 rounded hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-white">Cancel</button>
        </form>
      )}
    </div>
  );
}

function RouteSection({
  route,
  encounters,
  teamFull,
  onAdd,
  onStatusChange,
  onDelete,
  onEdit,
}: {
  route: RouteDef;
  encounters: Encounter[];
  teamFull: boolean;
  onAdd: (routeId: string, pokemon: string, nickname: string, status: Status) => void;
  onStatusChange: (encounterId: string, newStatus: Status) => void;
  onDelete: (encounterId: string) => void;
  onEdit: (encounterId: string, details: Pick<Encounter, "pokemon" | "nickname">) => void;
}) {
  const pool = route.catchPool ?? [];
  const [species, setSpecies] = useState(pool[0] ?? "");
  const [nickname, setNickname] = useState("");
  const [status, setStatus] = useState<Status>("Team");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fieldId = useId();
  const logStatus = teamFull && status === "Team" ? "Boxed" : status;

  function handleLog() {
    if (encounters.length > 0 || !species || !nickname.trim()) return;
    onAdd(route.id, species, nickname.trim(), logStatus);
    setNickname("");
    setStatus("Team");
    headingRef.current?.focus();
  }

  return (
    <ProgressionSection title={route.name} count={encounters.length} headingRef={headingRef}>
      <div className="p-4 space-y-3">
        {encounters.length === 0 && (pool.length > 0 ? (
          <div className="flex flex-wrap items-end gap-2">
            {species && (
              <div className="shrink-0 self-center w-10 h-10 rounded-md bg-gray-800 flex items-center justify-center overflow-hidden">
                <PokemonSprite species={species} size={36} />
              </div>
            )}
            <div className="space-y-1 min-w-[140px] flex-1">
              <label htmlFor={`${fieldId}-species`} className="block text-xs text-gray-400">Pokémon</label>
              <select
                id={`${fieldId}-species`}
                value={species}
                aria-label={`Pokémon for ${route.name}`}
                onChange={(e) => setSpecies(e.target.value)}
                className="w-full px-2 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm text-white focus:outline-none focus:border-red-500"
              >
                {pool.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 min-w-[120px] flex-1">
              <label htmlFor={`${fieldId}-nickname`} className="block text-xs text-gray-400">Nickname</label>
              <input
                id={`${fieldId}-nickname`}
                aria-label={`Nickname for ${route.name}`}
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLog()}
                placeholder="Nickname"
                className="w-full px-2 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
              />
            </div>
            <div className="space-y-1 min-w-[90px]">
              <label htmlFor={`${fieldId}-status`} className="block text-xs text-gray-400">Status</label>
              <select
                id={`${fieldId}-status`}
                aria-label={`Initial status for ${route.name}`}
                value={logStatus}
                onChange={(e) => setStatus(e.target.value as Status)}
                className="w-full px-2 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm text-white focus:outline-none focus:border-red-500"
              >
                {!teamFull && <option value="Team">Team</option>}
                <option value="Boxed">Boxed</option>
                <option value="Dead">Dead</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => handleLog()}
              disabled={!species || !nickname.trim()}
              className="px-4 py-1.5 bg-red-500 hover:bg-red-400 disabled:bg-gray-700 disabled:text-gray-500 disabled:cursor-not-allowed text-white text-sm font-semibold rounded transition-colors"
            >
              Log
            </button>
          </div>
        ) : (
          <p className="text-gray-600 text-sm italic">
            No encounter data for this area.
          </p>
        ))}

        {encounters.map((encounter) => (
          <div
            key={encounter.id}
            className="flex flex-wrap items-center bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 gap-3"
          >
            <div className="shrink-0 w-10 h-10 rounded-md bg-gray-800 flex items-center justify-center overflow-hidden">
              <PokemonSprite species={encounter.pokemon} size={36} />
            </div>
            <div className="flex-1 min-w-0">
              <span className="font-medium text-white">
                {encounter.nickname}
              </span>
              <span className="text-gray-500 text-sm ml-1.5">
                {encounter.pokemon}
              </span>
            </div>
            <select
              value={encounter.status}
              onChange={(e) =>
                onStatusChange(encounter.id, e.target.value as Status)
              }
              className={`bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm focus:outline-none shrink-0 ${STATUS_COLORS[encounter.status]}`}
              aria-label={`Status for ${encounter.nickname}`}
            >
              {encounter.status === "Team" && <option value="Team">Team</option>}
              <option value="Boxed">Boxed</option>
              <option value="Dead">Dead</option>
            </select>
            <EditEncounterAction encounter={encounter} pool={pool} onSave={(details) => onEdit(encounter.id, details)} />
            <DeleteEncounterAction encounter={encounter} routeName={route.name} onDelete={() => {
              onDelete(encounter.id);
              headingRef.current?.focus();
            }} />
          </div>
        ))}
      </div>
    </ProgressionSection>
  );
}

export default function Tracker() {
  const [run, setRun] = useActiveRun();

  const pack = run ? getGamePack(run.gameId) : undefined;
  const routesById = useMemo(
    () => (pack ? routeMap(pack.routes) : new Map<string, RouteDef>()),
    [pack],
  );
  const bossesById = useMemo(
    () => (pack ? bossMap(pack.bosses) : new Map<string, BossDef>()),
    [pack],
  );

  function handleAddEncounter(
    routeId: string,
    pokemon: string,
    nickname: string,
    status: Status,
  ) {
    const newEncounter: Encounter = {
      id: crypto.randomUUID(),
      routeId,
      pokemon,
      nickname,
      status,
    };
    setRun((current) => current ? addEncounter(current, newEncounter) : current);
  }

  function handleStatusChange(encounterId: string, newStatus: Status) {
    setRun((current) =>
      current ? changeEncounterStatus(current, encounterId, newStatus) : current,
    );
  }

  function handleDeleteEncounter(encounterId: string) {
    setRun((current) => deleteEncounter(current, encounterId));
  }

  if (!run) return <NoActiveRun />;

  if (!pack) {
    return (
      <div className="text-center py-16 text-gray-400 space-y-2">
        <p>
          Unknown game pack{" "}
          <span className="text-white font-mono">{run.gameId}</span>.
        </p>
        <Link to="/new-run" className="text-red-400 hover:underline">
          Start a new run
        </Link>
      </div>
    );
  }

  const displayTitle = run.gameTitle ?? run.gameId;
  const teamFull = isTeamFull(run.encounters);
  const counts = run.encounters.reduce(
    (totals, encounter) => {
      totals[encounter.status] += 1;
      return totals;
    },
    { Team: 0, Boxed: 0, Dead: 0 },
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">{run.name}</h1>
        <p className="text-gray-400">{displayTitle}</p>
      </div>

      <dl
        aria-label="Encounter totals"
        aria-live="polite"
        aria-atomic="true"
        className="grid grid-cols-2 sm:grid-cols-4 gap-3"
      >
        {(["Team", "Boxed", "Dead", "Total"] as const).map((label) => (
          <div key={label} className="rounded-xl border border-gray-800 bg-gray-900/50 px-4 py-3">
            <dt className={`text-sm ${label === "Total" ? "text-gray-400" : STATUS_COLORS[label]}`}>
              {label}
            </dt>
            <dd className="text-2xl font-bold text-white tabular-nums">
              {label === "Total" ? run.encounters.length : counts[label]}
            </dd>
          </div>
        ))}
      </dl>

      <RunAnalytics encounters={run.encounters} />

      <div className="space-y-6">
        <h2 className="text-lg font-semibold text-white">Progression</h2>
        {pack.progression.map((segment, index) => {
          if (segment.kind === "route") {
            const route = routesById.get(segment.routeId);
            if (!route) return null;
            const forRoute = run.encounters.filter(
              (e) => e.routeId === segment.routeId,
            );
            return (
              <RouteSection
                key={`${run.id}-route-${segment.routeId}-${index}`}
                route={route}
                encounters={forRoute}
                teamFull={teamFull}
                onAdd={handleAddEncounter}
                onStatusChange={handleStatusChange}
                onDelete={handleDeleteEncounter}
                onEdit={(id, details) => setRun((current) => editEncounter(current, id, details))}
              />
            );
          }

          const boss = bossesById.get(segment.bossId);
          if (!boss) return null;
          return (
            <ProgressionSection
              key={`${run.id}-boss-${segment.bossId}-${index}`}
              title={boss.name}
              location={boss.location}
            >
              <div className="p-4 overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="text-gray-400 border-b border-gray-800">
                      <th className="py-2 pr-4 font-medium">Pokémon</th>
                      <th className="py-2 pr-4 font-medium">Types</th>
                      <th className="py-2 pr-4 font-medium">Moves</th>
                      <th className="py-2 font-medium">Item</th>
                    </tr>
                  </thead>
                  <tbody>
                    {boss.team.map((member, i) => (
                      <tr
                        key={`${boss.id}-${member.species}-${i}`}
                        className="border-b border-gray-800/80 last:border-0"
                      >
                        <td className="py-2 pr-4 text-white">
                          <span className="inline-flex items-center gap-1.5">
                            <PokemonSprite species={member.species} size={28} />
                            {member.species}
                          </span>
                        </td>
                        <td className="py-2 pr-4 text-gray-300">
                          {member.types.join(" / ")}
                        </td>
                        <td className="py-2 pr-4 text-gray-300">
                          {member.moves.join(", ")}
                        </td>
                        <td className="py-2 text-gray-300">
                          {member.item ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ProgressionSection>
          );
        })}
      </div>

      {run.encounters.length === 0 ? (
        <p className="text-gray-500 text-center py-4">
          No encounters logged yet. Your journey begins.
        </p>
      ) : null}
    </div>
  );
}
