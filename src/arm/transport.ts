/** Common interface for every way of talking to the arm (Web Serial, BLE, Mock). */
export interface ArmTransport {
  readonly name: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Write one raw ASCII line (must already end with \n). */
  write(line: string): Promise<void>;
  isConnected(): boolean;
  onLine: (line: string) => void;
  onDisconnect: () => void;
}

/** Splits an incoming byte/text stream into lines. */
export class LineSplitter {
  private buf = '';
  constructor(private emit: (line: string) => void) {}
  push(text: string) {
    this.buf += text;
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, '').trim();
      this.buf = this.buf.slice(i + 1);
      if (line) this.emit(line);
    }
    if (this.buf.length > 256) this.buf = ''; // garbage guard
  }
}
