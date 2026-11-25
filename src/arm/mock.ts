import { GRIPS, PROTOCOL } from '../config';
import { ArmTransport } from './transport';

/** Simulated arm: no hardware. Replies like the real firmware after a short delay. */
export class MockTransport implements ArmTransport {
  readonly name = 'Mock Arm (no hardware)';
  onLine: (line: string) => void = () => {};
  onDisconnect: () => void = () => {};
  private connected = false;

  async connect() {
    await new Promise((r) => setTimeout(r, 300));
    this.connected = true;
  }

  async write(line: string) {
    if (!this.connected) throw new Error('Not connected');
    const cmd = line.trim();
    const isGrip = cmd.startsWith('G:') && (GRIPS as readonly string[]).includes(cmd.slice(2));
    const reply = cmd === 'STOP' || isGrip ? PROTOCOL.okReply : `${PROTOCOL.errPrefix}unknown command`;
    setTimeout(() => this.connected && this.onLine(reply), cmd === 'STOP' ? 20 : 120);
  }

  isConnected() {
    return this.connected;
  }

  async disconnect() {
    this.connected = false;
    this.onDisconnect();
  }
}
