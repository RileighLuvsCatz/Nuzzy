import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { GAME_OPTIONS } from "../data/games";
import { createRun, saveRun } from "../run/storage";

export default function NewRun() {
  const navigate = useNavigate();
  const [runName, setRunName] = useState("");
  const [saveError, setSaveError] = useState("");

  const firstSelectable = GAME_OPTIONS.find((g) => !g.disabled);
  const [gameId, setGameId] = useState(firstSelectable?.id ?? "");

  function handleStart() {
    if (!runName.trim() || !gameId) return;
    const option = GAME_OPTIONS.find((g) => g.id === gameId);
    if (option?.disabled) return;
    try {
      const run = createRun({
        name: runName.trim(),
        gameId,
        gameTitle: option?.title,
      });
      saveRun(run);
    } catch {
      setSaveError("Could not save your run in this browser. Your name and game selection are still here. Try Begin run again when browser storage is available.");
      return;
    }
    setSaveError("");
    navigate("/tracker");
  }

  return (
    <div className="max-w-md mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-white">Start a new run</h1>

      <div className="space-y-1">
        <label htmlFor="run-name" className="block text-sm text-gray-400">
          Run name
        </label>
        <input
          id="run-name"
          type="text"
          value={runName}
          onChange={(e) => setRunName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleStart()}
          placeholder="e.g. Emerald Nuzlocke"
          className="w-full px-3 py-2 bg-gray-900 border border-gray-800 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-red-500"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="game" className="block text-sm text-gray-400">
          Game
        </label>
        <select
          id="game"
          value={gameId}
          onChange={(e) => setGameId(e.target.value)}
          className="w-full px-3 py-2 bg-gray-900 border border-gray-800 rounded-lg text-white focus:outline-none focus:border-red-500"
        >
          {GAME_OPTIONS.map((g) => (
            <option key={g.id} value={g.id} disabled={g.disabled}>
              {g.title}
            </option>
          ))}
        </select>
      </div>

      {saveError && (
        <p role="alert" className="text-sm text-red-400">
          {saveError}
        </p>
      )}

      <button
        type="button"
        onClick={handleStart}
        disabled={!runName.trim() || !gameId}
        className="w-full py-3 bg-red-500 hover:bg-red-400 disabled:bg-gray-700 disabled:text-gray-500 disabled:cursor-not-allowed text-white font-semibold rounded-lg transition-colors"
      >
        Begin run
      </button>
    </div>
  );
}
