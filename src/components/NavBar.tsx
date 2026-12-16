import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { deleteRun, getRunsSnapshot, setActiveRun, subscribeToRuns } from "../run/storage";
import { useActiveRun } from "../run/useActiveRun";
import type { Run } from "../types";
import { downloadRunLibrary } from "../run/backup";

const TABS = [
  { to: "/tracker", label: "Tracker" },
  { to: "/box", label: "Box" },
  { to: "/graveyard", label: "Graveyard" },
] as const;

function SavedRunItem({ run, onPick, onDelete, onFocusRemoved }: {
  run: Run;
  onPick: (id: string) => void;
  onDelete: (id: string) => void;
  onFocusRemoved: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLLIElement>(null);

  useLayoutEffect(() => {
    const row = rowRef.current;
    return () => {
      // A renamed/deleted row loses its confirmation and focused controls.
      if (row?.contains(document.activeElement)) onFocusRemoved();
    };
  }, [onFocusRemoved]);

  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
  }, [confirming]);

  function cancel() {
    setConfirming(false);
    setError(null);
    deleteButton.current?.focus();
  }

  return (
    <li ref={rowRef} className="border-b border-gray-700 last:border-0">
      <button
        type="button"
        onClick={() => onPick(run.id)}
        className="w-full text-left px-4 py-2 hover:bg-gray-700 transition-colors"
      >
        <span className="block text-sm text-white font-medium truncate">{run.name}</span>
        <span className="block text-xs text-gray-400 truncate">
          {run.gameTitle ?? run.gameId} &middot; {new Date(run.createdAt).toLocaleDateString()}
        </span>
      </button>
      <button
        ref={deleteButton}
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={`Delete run ${run.name}`}
        aria-expanded={confirming}
        className="mx-4 mb-2 text-sm text-red-300 hover:text-red-200 focus-visible:outline-2 focus-visible:outline-red-400"
      >
        Delete
      </button>
      {confirming && (
        <div
          role="group"
          aria-label={`Confirm deletion of run ${run.name}`}
          className="px-4 pb-3 text-sm text-gray-200"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              cancel();
            }
          }}
        >
          <p className="break-words">Delete “{run.name}” and all its encounters? This cannot be undone.</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <button ref={cancelButton} type="button" onClick={cancel} className="rounded px-2 py-1 bg-gray-700 focus-visible:outline-2 focus-visible:outline-red-400">Cancel</button>
            <button
              type="button"
              className="rounded px-2 py-1 bg-red-900 text-red-100 focus-visible:outline-2 focus-visible:outline-red-400"
              onClick={() => {
                try {
                  onDelete(run.id);
                } catch {
                  setError("Could not delete this run. Please try again.");
                }
              }}
            >Confirm delete</button>
          </div>
          {error && <p role="alert" className="mt-2 text-red-300">{error}</p>}
        </div>
      )}
    </li>
  );
}

function RenameRunAction({ run, onSave }: { run: Run; onSave: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(run.name);
  const [error, setError] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const errorId = useId();

  function finish() {
    setEditing(false);
    setError(false);
    buttonRef.current?.focus();
  }

  return (
    <div className="border-t border-gray-700 p-3" onKeyDown={(event) => {
      if (editing && event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
        finish();
      }
    }}>
      <button ref={buttonRef} type="button" aria-expanded={editing}
        onClick={() => { setName(run.name); setError(false); setEditing(true); }}
        className="text-sm text-red-300 hover:text-red-200 rounded focus-visible:outline-2 focus-visible:outline-white">
        Rename active run
      </button>
      {editing && (
        <form className="mt-2 space-y-2" onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) { setError(true); return; }
          onSave(name.trim());
          finish();
        }}>
          <label htmlFor={inputId} className="block text-sm text-gray-300">Run name</label>
          <input id={inputId} autoFocus type="text" value={name}
            onChange={(event) => { setName(event.target.value); setError(false); }}
            aria-invalid={error} aria-describedby={error ? errorId : undefined}
            className="w-full min-w-0 px-2 py-1.5 bg-gray-900 border border-gray-600 rounded text-sm text-white focus-visible:outline-2 focus-visible:outline-red-400" />
          {error && <p id={errorId} role="alert" className="text-sm text-red-300">Enter a run name.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="px-3 py-1.5 text-sm text-white bg-red-700 rounded hover:bg-red-600 focus-visible:outline-2 focus-visible:outline-white">Save name</button>
            <button type="button" onClick={finish} className="px-3 py-1.5 text-sm text-white bg-gray-700 rounded hover:bg-gray-600 focus-visible:outline-2 focus-visible:outline-white">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [activeRun, updateRun] = useActiveRun();
  const [open, setOpen] = useState(false);
  const runs = useSyncExternalStore(subscribeToRuns, getRunsSnapshot);
  const [exportError, setExportError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pickerId = useId();
  const focusTrigger = useCallback(() => triggerRef.current?.focus(), []);

  function toggleMenu() {
    setExportError(null);
    setOpen(!open);
  }

  function handleExport() {
    setExportError(null);
    try {
      downloadRunLibrary();
    } catch {
      setExportError("Could not start the download. Please try exporting again.");
    }
  }

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  function handlePick(id: string) {
    setActiveRun(id);
    setOpen(false);
    triggerRef.current?.focus();
    navigate("/tracker", { state: { activeRunId: id }, replace: true });
  }

  function handleDelete(id: string) {
    deleteRun(id);
    triggerRef.current?.focus();
  }

  return (
    <nav className="bg-gray-900 border-b border-gray-800 px-4 py-3">
      <div className="max-w-4xl mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0 sm:flex-1">
          <Link
            to="/"
            className="shrink-0 text-xl font-bold text-red-400 hover:text-red-300"
          >
            Nuzzy
          </Link>

          <div ref={ref} className="relative min-w-0" onKeyDown={(event) => {
            if (open && event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              triggerRef.current?.focus();
            }
          }}>
            <button
              ref={triggerRef}
              type="button"
              onClick={toggleMenu}
              className="flex items-center gap-2 max-w-full text-gray-400 hover:text-white transition-colors p-1 rounded hover:bg-gray-800"
              aria-label="Load Run"
              aria-expanded={open}
              aria-controls={pickerId}
              title="Load Run"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-5 h-5 shrink-0"
                aria-hidden="true"
              >
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                <polyline points="17 21 17 13 7 13 7 21" />
                <polyline points="7 3 7 8 15 8" />
              </svg>
              <span className="truncate text-sm text-gray-200" title={activeRun?.name}>
                {activeRun?.name ?? "No active run"}
              </span>
            </button>
            {open && (
              <div id={pickerId} className="absolute left-0 mt-2 w-64 max-w-[calc(100vw-7rem)] bg-gray-800 border border-gray-700 rounded-lg shadow-lg z-50 overflow-hidden">
                {runs.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-gray-400">
                    No saved runs.
                  </p>
                ) : (
                  <ul className="max-h-64 overflow-y-auto">
                    {runs
                      .slice()
                      .sort(
                        (a, b) =>
                          new Date(b.createdAt).getTime() -
                          new Date(a.createdAt).getTime(),
                      )
                      .map((r) => (
                        <SavedRunItem
                          key={JSON.stringify([r.id, r.name])}
                          run={r}
                          onPick={handlePick}
                          onDelete={handleDelete}
                          onFocusRemoved={focusTrigger}
                        />
                      ))}
                  </ul>
                )}
                {activeRun && (
                  <RenameRunAction key={activeRun.id} run={activeRun} onSave={(name) => {
                    updateRun((current) => ({ ...current, name }));
                  }} />
                )}
                <div className="border-t border-gray-700">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="w-full text-left px-4 py-2 text-sm text-white hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-red-400 focus-visible:-outline-offset-2"
                  >
                    Export all runs
                  </button>
                  <p className="px-4 pb-3 text-xs text-gray-400">
                    Download a JSON backup of every saved run.
                  </p>
                  {exportError && (
                    <p role="alert" className="px-4 pb-3 text-sm text-red-300">{exportError}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0">
          {TABS.map((tab) => {
            const active = location.pathname === tab.to;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                aria-current={active ? "page" : undefined}
                className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
                  active
                    ? "bg-gray-800 text-white"
                    : "text-gray-400 hover:text-white hover:bg-gray-800/50"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
