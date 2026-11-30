/**
 * GripSense hardware + app configuration.
 * EVERYTHING about your arm lives here: grips, command format, Bluetooth settings.
 * The firmware (firmware/gripsense_arm/gripsense_arm.ino) must use the same grip names.
 */

/** Grips the arm supports. Order = order of manual buttons in the UI. */
export const GRIPS = ['OPEN', 'POWER', 'PINCH', 'TRIPOD', 'KEY', 'POINT'] as const;
export type Grip = (typeof GRIPS)[number];

/** Human-readable descriptions (shown in UI and given to the AI as context). */
export const GRIP_INFO: Record<Grip, { label: string; emoji: string; useFor: string }> = {
  OPEN:   { label: 'Open',   emoji: '🖐️', useFor: 'release / let go / relax the hand' },
  POWER:  { label: 'Power',  emoji: '✊', useFor: 'full fist: bottles, cups, handles, large round objects' },
  PINCH:  { label: 'Pinch',  emoji: '🤏', useFor: 'thumb + index tip: small/thin items, coins, pills, cards' },
  TRIPOD: { label: 'Tripod', emoji: '👌', useFor: 'thumb + index + middle: pens, pencils, small cylinders, cutlery' },
  KEY:    { label: 'Key',    emoji: '🔑', useFor: 'thumb onto side of index (lateral): keys, plates, flat thin objects' },
  POINT:  { label: 'Point',  emoji: '☝️', useFor: 'index extended: pressing buttons, typing, touchscreens' },
};

/**
 * Real hardware reference (the firmware is the source of truth: firmware/gripsense_arm/gripsense_arm.ino).
 * Arduino Uno + HC-05. Servos move ONE FINGER AT A TIME (attach -> move 600 ms -> detach) for power safety:
 * opening fingers first (thumb -> pinky), then closing fingers (pinky -> thumb).
 */
export const HARDWARE = {
  servoPins: { thumb: 3, index: 6, middle: 9, ring: 12, pinky: 5 },
  hc05: { rx: 10, tx: 11 },
  moveMsPerFinger: 600,
} as const;

/** Command protocol (one ASCII line per command). */
export const PROTOCOL = {
  gripCommand: (g: Grip) => `G:${g}\n`,
  stopCommand: 'STOP\n',
  okReply: 'OK',
  errPrefix: 'ERR:',
};

/** Transport options. 'serial' = Web Serial (DEFAULT: HC-05 Bluetooth Classic on laptop + Android Chrome, or USB). */
export type TransportKind = 'serial' | 'ble' | 'mock';

export const SERIAL = {
  baudRate: 9600, // HC-05 default. Must match the firmware.
  /** Standard Serial Port Profile UUID — lets Chrome list Bluetooth RFCOMM devices directly. */
  sppServiceClassId: '00001101-0000-1000-8000-00805f9b34fb',
};

/** BLE Nordic UART Service — kept for a future ESP32 / HM-10. Not used by the HC-05. */
export const BLE = {
  service: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  rx: '6e400002-b5a3-f393-e0a9-e50e24dcca9e', // app -> arm (write)
  tx: '6e400003-b5a3-f393-e0a9-e50e24dcca9e', // arm -> app (notify)
  namePrefix: '', // e.g. 'GripSense' to filter the picker; empty = accept all with NUS service
};

/** AI settings. Cloud model names must always be explicit. */
export const AI = {
  cloudModel: 'gemini-3.5-flash-lite', // reflex fallback when a device has no Gemini Nano
  brainModel: 'gemini-3.6-flash', // cloud brain: deeper reasoning, planning, learning (check the model list in Firebase console)
  defaultConfidenceThreshold: 0.6,
  imageMaxSide: 512, // downscale frames before sending (faster, cheaper, less data)
  jpegQuality: 0.8,
};

/** Voice words matched locally with NO AI (fast + safe). */
export const LOCAL_VOICE_KEYWORDS: Record<string, Grip | 'STOP'> = {
  stop: 'STOP', halt: 'STOP', freeze: 'STOP',
  open: 'OPEN', release: 'OPEN',
  fist: 'POWER', power: 'POWER',
  pinch: 'PINCH', tripod: 'TRIPOD', key: 'KEY', point: 'POINT',
};
