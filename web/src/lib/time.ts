export function formatElapsedSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function getElapsedSeconds(startAt?: string | null, endAt?: string | null): number | null {
  if (!startAt) return null;
  const startMs = new Date(startAt).getTime();
  const endMs = endAt ? new Date(endAt).getTime() : Date.now();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null;
  return Math.floor((endMs - startMs) / 1000);
}

export function formatDurationLabel(seconds: number | null): string {
  if (seconds === null) return "Unavailable";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}
