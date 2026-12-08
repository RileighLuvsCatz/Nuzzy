import { serializeRunLibrary } from "./storage";

export function downloadRunLibrary(): void {
  downloadText(serializeRunLibrary(), "nuzzy-runs", "application/json", "json");
}

export function downloadRawLibrary(raw: string): void {
  downloadText(raw, "nuzzy-recovery", "text/plain;charset=utf-8", "txt");
}

function downloadText(text: string, prefix: string, type: string, extension: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.${extension}`;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to begin consuming the download before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
