import type { Role } from '../firebase';

export type LogKind = 'info' | 'warn' | 'error' | 'stop';
export interface LogBadge { role: Role; source: 'on_device' | 'in_cloud'; ms: number }

const MAX = 10;

export function createLog(list: HTMLOListElement) {
  return function log(msg: string, kind: LogKind = 'info', badge?: LogBadge) {
    const li = document.createElement('li');
    li.className = `log-${kind}`;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    li.innerHTML = `<time>${time}</time> `;
    if (badge) li.appendChild(makeBadge(badge));
    li.append(' ', msg);
    list.prepend(li);
    while (list.children.length > MAX) list.lastElementChild!.remove();
  };
}

/** "⚡ Reflex (local)", "☁️ Reflex (cloud)" (device without Nano) or "☁️ Brain (cloud)", plus latency. */
export function badgeLabel(b: LogBadge): string {
  const where = b.source === 'on_device' ? '⚡ Reflex (local)' : b.role === 'brain' ? '☁️ Brain (cloud)' : '☁️ Reflex (cloud)';
  return `${where} · ${b.ms} ms`;
}
export function makeBadge(b: LogBadge): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = `badge ${b.role === 'brain' ? 'badge-brain' : b.source === 'on_device' ? 'badge-device' : 'badge-cloud'}`;
  s.textContent = badgeLabel(b);
  return s;
}
