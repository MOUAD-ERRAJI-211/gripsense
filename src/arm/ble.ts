import { BLE } from '../config';
import { ArmTransport, LineSplitter } from './transport';

/** Web Bluetooth (BLE) transport using the Nordic UART Service. For ESP32 / HM-10-class boards. */
export class BleTransport implements ArmTransport {
  readonly name = 'Bluetooth LE (NUS)';
  onLine: (line: string) => void = () => {};
  onDisconnect: () => void = () => {};
  private device: BluetoothDevice | null = null;
  private rx: BluetoothRemoteGATTCharacteristic | null = null;
  private enc = new TextEncoder();

  async connect() {
    if (!navigator.bluetooth) throw new Error('Web Bluetooth is not supported in this browser.');
    const filters = BLE.namePrefix
      ? [{ namePrefix: BLE.namePrefix, services: [BLE.service] }]
      : [{ services: [BLE.service] }];
    const device = await navigator.bluetooth.requestDevice({ filters, optionalServices: [BLE.service] });
    device.addEventListener('gattserverdisconnected', () => {
      this.device = null;
      this.rx = null;
      this.onDisconnect();
    });
    const server = await device.gatt!.connect();
    const svc = await server.getPrimaryService(BLE.service);
    this.rx = await svc.getCharacteristic(BLE.rx);
    const tx = await svc.getCharacteristic(BLE.tx);
    const dec = new TextDecoder();
    const splitter = new LineSplitter((l) => this.onLine(l));
    tx.addEventListener('characteristicvaluechanged', () => {
      if (tx.value) splitter.push(dec.decode(tx.value));
    });
    await tx.startNotifications();
    this.device = device;
  }

  async write(line: string) {
    if (!this.rx) throw new Error('Not connected');
    await this.rx.writeValueWithoutResponse(this.enc.encode(line));
  }

  isConnected() {
    return !!this.device?.gatt?.connected;
  }

  async disconnect() {
    this.device?.gatt?.disconnect(); // fires gattserverdisconnected -> onDisconnect
  }
}
