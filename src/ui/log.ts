export type LogKind = 'info' | 'warn' | 'error' | 'stop';
export interface LogBadge { source: 'on_device' | 'in_cloud'; ms: number }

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

export function makeBadge(b: LogBadge): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = `badge ${b.source === 'on_device' ? 'badge-device' : 'badge-cloud'}`;
  s.textContent = `${b.source === 'on_device' ? '⚡ On-device' : '☁️ Cloud'} · ${b.ms} ms`;
  return s;
}
