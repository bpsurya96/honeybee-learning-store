export function withBase(p: string): string {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  return `${base}${p.startsWith("/") ? p : "/" + p}`;
}
