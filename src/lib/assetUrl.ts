/** Resolves files in public/ for both Vite dev and sub-path static hosting. */
export function assetUrl(path: string): string {
  // Node-based domain tests import content modules without Vite's `import.meta.env`.
  const baseUrl = import.meta.env?.BASE_URL ?? '/';
  return `${baseUrl}${path.replace(/^\/+/, '')}`;
}
