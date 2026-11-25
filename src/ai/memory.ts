/**
 * Local memory (localStorage only; never leaves the device except as TEXT sent to the brain
 * when the user taps "Learn" / "Report", or the once-a-day auto-learn).
 *  - usage log: object, local grip, brain suggestion, what the user finally chose, corrections
 *  - personal rules learned by the brain (+ rules the user deleted, so they are not re-learned)
 */
import { type Grip, GRIPS } from '../config.ts';

export type UsageSource = 'camera' | 'voice' | 'text';
export type FinalHow = 'auto' | 'confirmed' | 'rejected' | 'brain' | 'correction';
export interface UsageEntry {
  id: string;
  t: number;
  source: UsageSource;
  object?: string;
  description?: string;
  phrase?: string;
  localGrip: Grip | null;
  localConfidence?: number;
  brainGrip?: Grip | null;
  brainAdvice?: string;
  finalGrip?: Grip | null;
  how?: FinalHow;
}

const K_USAGE = 'gripsense.usage.v1';
const K_RULES = 'gripsense.rules.v1';
const K_REJECTED = 'gripsense.rules.rejected.v1';
const K_LEARN = 'gripsense.learn.last.v1';
const MAX_ENTRIES = 300;
/** A manual grip pressed within this window after an AI choice counts as a correction. */
export const CORRECTION_WINDOW_MS = 30_000;

const read = <T>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null') ?? d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

// ---------------------------------------------------------------- usage log
export function loadUsage(): UsageEntry[] {
  return read<UsageEntry[]>(K_USAGE, []);
}
export function addUsage(e: Omit<UsageEntry, 'id' | 't'>): UsageEntry {
  const entry: UsageEntry = { ...e, id: Math.random().toString(36).slice(2, 10), t: Date.now() };
  const all = loadUsage();
  all.push(entry);
  write(K_USAGE, all.slice(-MAX_ENTRIES));
  return entry;
}
export function updateUsage(id: string, patch: Partial<UsageEntry>) {
  const all = loadUsage();
  const e = all.find((x) => x.id === id);
  if (!e) return;
  Object.assign(e, patch);
  write(K_USAGE, all);
}
export function clearUsage() {
  write(K_USAGE, []);
}

/** If the user presses a manual grip soon after an AI choice and it differs, record a correction. */
export function noteManualGrip(grip: Grip, now = Date.now()): UsageEntry | null {
  const last = loadUsage().at(-1);
  if (!last || now - last.t > CORRECTION_WINDOW_MS || last.how === 'correction') return null;
  if (last.finalGrip === grip) return null;
  if (last.finalGrip == null && last.localGrip === grip) return null;
  updateUsage(last.id, { finalGrip: grip, how: 'correction' });
  return { ...last, finalGrip: grip, how: 'correction' };
}

// ---------------------------------------------------------------- pure text formatting (testable)
export function formatUsageLine(e: UsageEntry): string {
  const when = new Date(e.t).toISOString().slice(0, 16).replace('T', ' ');
  const what = e.object ? `object: ${e.object}${e.description ? ` (${e.description})` : ''}` : `phrase: "${e.phrase ?? ''}"`;
  const brain = e.brainGrip ? ` | brain: ${e.brainGrip}` : e.brainAdvice ? ` | brain advice: ${e.brainAdvice}` : '';
  const final = e.finalGrip ? ` | final: ${e.finalGrip}${e.how ? ` (${e.how})` : ''}` : e.how === 'rejected' ? ' | user rejected' : '';
  return `${when} | ${e.source} | ${what} | local: ${e.localGrip ?? '-'}${brain}${final}`;
}

export interface UsageStats {
  total: number;
  byFinalGrip: Record<string, number>;
  corrections: number;
  brainApplied: number;
  rejected: number;
  topObjects: [string, number][];
}
export function usageStats(entries: UsageEntry[]): UsageStats {
  const byFinalGrip: Record<string, number> = Object.fromEntries(GRIPS.map((g) => [g, 0]));
  const objects = new Map<string, number>();
  let corrections = 0, brainApplied = 0, rejected = 0;
  for (const e of entries) {
    const g = e.finalGrip ?? (e.how === 'rejected' ? null : e.localGrip);
    if (g) byFinalGrip[g]++;
    if (e.how === 'correction') corrections++;
    if (e.how === 'brain') brainApplied++;
    if (e.how === 'rejected') rejected++;
    if (e.object) objects.set(e.object.toLowerCase(), (objects.get(e.object.toLowerCase()) ?? 0) + 1);
  }
  const topObjects = [...objects.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { total: entries.length, byFinalGrip, corrections, brainApplied, rejected, topObjects };
}
export function lastWeek(entries: UsageEntry[], now = Date.now()) {
  return entries.filter((e) => now - e.t <= 7 * 24 * 3600 * 1000);
}

// ---------------------------------------------------------------- personal rules
export function loadRules(): string[] {
  return read<string[]>(K_RULES, []);
}
export function saveRules(r: string[]) {
  write(K_RULES, r);
}
export function loadRejectedRules(): string[] {
  return read<string[]>(K_REJECTED, []);
}
export function deleteRule(rule: string) {
  saveRules(loadRules().filter((r) => r !== rule));
  write(K_REJECTED, [...new Set([...loadRejectedRules(), rule])].slice(-50));
}

// ---------------------------------------------------------------- learn scheduling
export function lastLearn(): { t: number; count: number } {
  return read(K_LEARN, { t: 0, count: 0 });
}
export function markLearned(count: number) {
  write(K_LEARN, { t: Date.now(), count });
}
/** Auto-learn: at most once per day, only when online and there are >= 5 new entries. */
export function shouldAutoLearn(now = Date.now(), entries = loadUsage().length, last = lastLearn()) {
  return now - last.t > 24 * 3600 * 1000 && entries - last.count >= 5;
}
