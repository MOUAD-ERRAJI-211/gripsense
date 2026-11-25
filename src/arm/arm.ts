import { GRIPS, Grip, PROTOCOL, TransportKind } from '../config';
import { ArmTransport } from './transport';
import { SerialTransport } from './serial';
import { BleTransport } from './ble';
import { MockTransport } from './mock';

export type ArmStatus = 'disconnected' | 'connecting' | 'connected';
export type CommandSource = 'manual' | 'camera-ai' | 'voice-local' | 'voice-ai' | 'keyboard' | 'confirm' | 'task';

export interface ArmEvents {
  status: (s: ArmStatus, transportName: string) => void;
  grip: (g: Grip | 'STOP') => void;
  reply: (line: string) => void;
  log: (msg: string, kind?: 'info' | 'warn' | 'error' | 'stop') => void;
}

export function isGrip(x: unknown): x is Grip {
  return typeof x === 'string' && (GRIPS as readonly string[]).includes(x);
}

/**
 * The ONLY module that writes to the arm.
 * Safety rules enforced here:
 *  - Only grips listed in config.GRIPS can ever be sent (commands are built here, never from AI text).
 *  - stop() bypasses everything, is sent immediately, and bumps `stopEpoch` so any AI request that
 *    started before the STOP can no longer move the arm.
 */
export class Arm {
  private transport: ArmTransport;
  private status: ArmStatus = 'disconnected';
  private _stopEpoch = 0;
  currentGrip: Grip | 'STOP' = 'OPEN';

  constructor(kind: TransportKind, private ev: ArmEvents) {
    this.transport = this.make(kind);
  }

  get stopEpoch() {
    return this._stopEpoch;
  }
  get transportName() {
    return this.transport.name;
  }
  get isMock() {
    return this.transport instanceof MockTransport;
  }
  isConnected() {
    return this.status === 'connected' && this.transport.isConnected();
  }

  private make(kind: TransportKind): ArmTransport {
    const t = kind === 'serial' ? new SerialTransport() : kind === 'ble' ? new BleTransport() : new MockTransport();
    t.onLine = (line) => this.handleReply(line);
    t.onDisconnect = () => {
      if (this.transport !== t) return;
      this.setStatus('disconnected');
      this.ev.log('Arm disconnected', 'warn');
    };
    return t;
  }

  async setTransport(kind: TransportKind) {
    if (this.transport.isConnected()) await this.disconnect();
    this.transport = this.make(kind);
    this.setStatus('disconnected');
  }

  private setStatus(s: ArmStatus) {
    this.status = s;
    this.ev.status(s, this.transport.name);
  }

  async connect() {
    if (this.status !== 'disconnected') return;
    this.setStatus('connecting');
    try {
      await this.transport.connect();
      this.setStatus('connected');
      this.ev.log(`Connected: ${this.transport.name}`);
    } catch (e) {
      this.setStatus('disconnected');
      const msg = (e as Error).message || String(e);
      // User closing the picker is not an error worth shouting about.
      this.ev.log(/cancel|No port selected|User cancelled/i.test(msg) ? 'Connection cancelled' : `Connect failed: ${msg}`, 'warn');
    }
  }

  async disconnect() {
    try {
      if (this.transport.isConnected()) await this.transport.write(PROTOCOL.stopCommand);
    } catch { /* ignore */ }
    await this.transport.disconnect();
    this.setStatus('disconnected');
  }

  /** EMERGENCY STOP. Never awaits AI, never throws, always invalidates pending AI actions. */
  stop(source: CommandSource | 'button' = 'button') {
    this._stopEpoch++;
    this.currentGrip = 'STOP';
    this.ev.grip('STOP');
    if (this.transport.isConnected()) {
      this.transport.write(PROTOCOL.stopCommand).catch((e) => this.ev.log(`STOP write failed: ${e.message}`, 'error'));
      this.ev.log(`STOP sent (${source})`, 'stop');
    } else {
      this.ev.log(`STOP pressed (${source}) — arm not connected`, 'stop');
    }
  }

  /**
   * Send a grip. `epoch` (optional) is the stopEpoch captured when an AI request started;
   * if a STOP happened since, the command is refused.
   */
  async sendGrip(grip: unknown, source: CommandSource, epoch?: number): Promise<boolean> {
    if (!isGrip(grip)) {
      this.ev.log(`Refused invalid grip "${String(grip)}"`, 'error');
      return false;
    }
    if (epoch !== undefined && epoch !== this._stopEpoch) {
      this.ev.log(`Ignored ${grip} from ${source}: STOP was pressed after the request started`, 'warn');
      return false;
    }
    if (!this.isConnected()) {
      this.ev.log(`Not connected — ${grip} not sent`, 'warn');
      return false;
    }
    try {
      await this.transport.write(PROTOCOL.gripCommand(grip));
      this.currentGrip = grip;
      this.ev.grip(grip);
      this.ev.log(`Grip ${grip} sent (${source})`);
      return true;
    } catch (e) {
      this.ev.log(`Send failed: ${(e as Error).message}`, 'error');
      return false;
    }
  }

  private handleReply(line: string) {
    this.ev.reply(line);
    if (line.startsWith(PROTOCOL.errPrefix)) this.ev.log(`Arm error: ${line.slice(PROTOCOL.errPrefix.length)}`, 'error');
  }
}
