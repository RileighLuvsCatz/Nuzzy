import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { getUnreadableLibrary, resetUnreadableLibrary, subscribeToRuns } from "../run/storage";
import { downloadRawLibrary } from "../run/backup";

export default function LibraryRecovery({ children }: { children: ReactNode }) {
  const raw = useSyncExternalStore(subscribeToRuns, getUnreadableLibrary);
  return raw === null ? children : <RecoveryActions key={raw} raw={raw} />;
}

function RecoveryActions({ raw }: { raw: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const resetButton = useRef<HTMLButtonElement>(null);
  const buttonClass = "px-4 py-2 rounded bg-gray-800 hover:bg-gray-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400";

  function cancel() {
    setConfirming(false);
    setError("");
    resetButton.current?.focus();
  }

  return (
    <main className="max-w-2xl mx-auto px-4 py-12 space-y-5">
      <h1 className="text-2xl font-bold">Recover saved run data</h1>
      <p role="alert">Saved run data could not be read. It may be damaged or from a newer version of Nuzzy. Your original data has been preserved; run changes are blocked to protect it.</p>
      <p>Download a raw recovery copy and keep it outside this browser before resetting. This copy preserves the original text for recovery; backup import is not available yet.</p>
      <button type="button" className={buttonClass} onClick={() => {
        try {
          downloadRawLibrary(raw);
          setError("");
        } catch {
          setError("Could not start the recovery download. Try again before resetting.");
        }
      }}>Download raw recovery copy</button>
      <p>Reset creates an empty run library and permanently replaces the unreadable data in this browser. Legacy saves and other browser data are kept.</p>
      <button ref={resetButton} type="button" className={buttonClass} onClick={() => {
        setError("");
        setConfirming(true);
      }}>Reset run library…</button>
      {confirming && (
        <section aria-label="Confirm run library reset" className="space-y-3 border border-red-400 rounded p-4" onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            cancel();
          }
        }}>
          <p>Replace the unreadable run library with an empty one? Keep your recovery download before continuing.</p>
          <button type="button" autoFocus className={buttonClass} onClick={cancel}>Cancel</button>
          <button type="button" className={buttonClass} onClick={() => {
            try {
              resetUnreadableLibrary(raw);
            } catch {
              setError("Could not reset the library. Data may have changed or storage may be unavailable. Review your data and try again.");
            }
          }}>Confirm reset</button>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
