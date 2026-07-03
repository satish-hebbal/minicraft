/** Exposes live objects on window for the headless verification script (scripts/verify.mjs). */

export function expose(name: string, value: unknown): void {
  (window as unknown as Record<string, unknown>)[name] = value;
}
