import { useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getGamePack } from "../data/games";
import { editDeathNote } from "../run/encounters";
import { useActiveRun } from "../run/useActiveRun";
import type { RouteDef } from "../types/game";
import type { Encounter } from "../types";
import PokemonSprite from "../components/PokemonSprite";
import NoActiveRun from "../components/NoActiveRun";

function routeMap(routes: RouteDef[]): Map<string, RouteDef> {
  return new Map(routes.map((r) => [r.id, r]));
}

function GraveyardCard({
  encounter,
  routeName,
  onSave,
}: {
  encounter: Encounter;
  routeName: string;
  onSave: (note: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(encounter.deathNote ?? "");
  const [error, setError] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  function close() {
    setEditing(false);
    setError("");
    buttonRef.current?.focus();
  }
  return (
    <div className="flex items-center bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 gap-3">
      <div className="shrink-0 w-10 h-10 rounded-md bg-gray-800 flex items-center justify-center overflow-hidden grayscale">
        <PokemonSprite species={encounter.pokemon} size={36} />
      </div>
      <div className="flex-1 min-w-0">
        <div>
          <span className="font-medium text-white">{encounter.nickname}</span>
          <span className="text-gray-500 text-sm ml-1.5">
            {encounter.pokemon}
          </span>
        </div>
        <p className="text-xs text-gray-400">{routeName}</p>
        <p className="text-xs text-gray-400">
          {encounter.diedAt ? <>Recorded death: <time dateTime={encounter.diedAt}>
            {new Date(encounter.diedAt).toLocaleString()}
          </time></> : "Death date unknown"}
        </p>
        {encounter.deathNote && <p className="text-sm text-gray-300 whitespace-pre-wrap break-words mt-2">{encounter.deathNote}</p>}
        <button ref={buttonRef} type="button" aria-expanded={editing}
          aria-label={`Death note for ${encounter.nickname} (${encounter.pokemon})`}
          onClick={() => { setNote(encounter.deathNote ?? ""); setEditing(true); }}
          className="text-sm text-red-400 rounded px-2 py-1 focus-visible:outline-2 focus-visible:outline-red-400">
          {encounter.deathNote ? "Edit death note" : "Add death note"}
        </button>
        {editing && <form className="space-y-2 mt-2" aria-label={`Edit death note for ${encounter.nickname}`}
          onKeyDown={(event) => {
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
          }}
          onSubmit={(event) => {
            event.preventDefault();
            try { onSave(note); close(); }
            catch { setError("Could not save the death note. Your draft is kept; try again."); }
          }}>
          <label htmlFor={inputId} className="block text-sm text-gray-300">Death note for {encounter.nickname}</label>
          <textarea id={inputId} autoFocus value={note} onChange={(event) => setNote(event.target.value)}
            className="w-full rounded bg-gray-800 text-white p-2 focus-visible:outline-2 focus-visible:outline-red-400" />
          <p className="text-xs text-gray-400">Leave blank to remove the note.</p>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="px-3 py-1.5 rounded bg-red-700 text-white focus-visible:outline-2 focus-visible:outline-white">Save note</button>
            <button type="button" onClick={close} className="px-3 py-1.5 rounded bg-gray-800 text-white focus-visible:outline-2 focus-visible:outline-white">Cancel</button>
          </div>
        </form>}
      </div>
      <span className="text-xs font-semibold text-red-400 shrink-0">Dead</span>
    </div>
  );
}

export default function Graveyard() {
  const [run, setRun] = useActiveRun();

  const pack = run ? getGamePack(run.gameId) : undefined;
  const routesById = useMemo(
    () => (pack ? routeMap(pack.routes) : new Map<string, RouteDef>()),
    [pack],
  );

  const deadEncounters = useMemo(
    () => (run?.encounters ?? []).filter((e) => e.status === "Dead"),
    [run],
  );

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

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">{run.name}</h1>
        <p className="text-gray-400">{displayTitle}</p>
      </div>

      <section className="border border-gray-800 rounded-xl overflow-hidden bg-gray-900/50">
        <div className="px-4 py-3 bg-gray-900 border-b border-gray-800">
          <h2 className="font-semibold text-white">Graveyard</h2>
          <span className="text-gray-500 text-sm">
            {deadEncounters.length} fallen
          </span>
        </div>
        <div className="p-4 space-y-3">
          {deadEncounters.length === 0 ? (
            <p className="text-gray-500 text-sm italic">
              No fallen Pokémon. Keep it that way.
            </p>
          ) : (
            deadEncounters.map((enc) => (
              <GraveyardCard
                key={`${run.id}:${enc.id}`}
                encounter={enc}
                onSave={(note) => setRun((current) => editDeathNote(current, enc.id, note))}
                routeName={routesById.get(enc.routeId)?.name ?? enc.routeId}
              />
            ))
          )}
        </div>
      </section>
    </div>
  );
}
