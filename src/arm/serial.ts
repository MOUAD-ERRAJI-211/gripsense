import { SERIAL } from '../config';
import { ArmTransport, LineSplitter } from './transport';

/**
 * Web Serial transport (the DEFAULT for the HC-05). Works with:
 *  - Android Chrome: HC-05 paired in Android settings, listed over Bluetooth RFCOMM (SPP)
 *  - Desktop Chrome/Edge: HC-05 as a paired COM port ("Outgoing" on Windows) or directly over RFCOMM
 *  - The Arduino plugged in over USB (bench testing)
 * Requires a secure context: https:// (Firebase Hosting) or http://localhost.
 */
export class SerialTransport implements ArmTransport {
  readonly name = 'Web Serial (HC-05 Bluetooth)';
  onLine: (line: string) => void = () => {};
  onDisconnect: () => void = () => {};
  private port: SerialPort | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private enc = new TextEncoder();

  async connect() {
    if (!window.isSecureContext) {
      throw new Error('Web Serial needs HTTPS. Open the https://<project>.web.app URL (or http://localhost on a laptop).');
    }
    if (!navigator.serial) {
      throw new Error('Web Serial is not available. Update Chrome (Android or desktop) or use Edge on desktop.');
    }
    // Including the Serial Port Profile UUID lets Chrome list paired Bluetooth Classic (RFCOMM)
    // devices like the HC-05 — required on Android, where there is no COM port.
    const port = await navigator.serial.requestPort({
      allowedBluetoothServiceClassIds: [SERIAL.sppServiceClassId],
    });
    await port.open({ baudRate: SERIAL.baudRate });
    this.port = port;
    this.writer = port.writable!.getWriter();
    port.addEventListener('disconnect', () => this.handleLost());
    void this.readLoop(port);
  }

  private async readLoop(port: SerialPort) {
    const dec = new TextDecoder();
    const splitter = new LineSplitter((l) => this.onLine(l));
    try {
      this.reader = port.readable!.getReader();
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) splitter.push(dec.decode(value, { stream: true }));
      }
    } catch {
      /* port lost */
    } finally {
      this.reader?.releaseLock();
      this.reader = null;
    }
  }

  private handleLost() {
    if (!this.port) return;
    this.port = null;
    this.writer = null;
    this.onDisconnect();
  }

  async write(line: string) {
    if (!this.writer) throw new Error('Not connected');
    await this.writer.write(this.enc.encode(line));
  }

  isConnected() {
    return this.port !== null;
  }

  async disconnect() {
    const port = this.port;
    if (!port) return;
    this.port = null;
    try { await this.reader?.cancel(); } catch { /* ignore */ }
    try { this.writer?.releaseLock(); } catch { /* ignore */ }
    this.writer = null;
    try { await port.close(); } catch { /* ignore */ }
    this.onDisconnect();
  }
}
