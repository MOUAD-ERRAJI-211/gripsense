/*
 * GripSense arm firmware — Arduino Uno + HC-05 (Bluetooth Classic SPP) + 5 servos (InMoov hand).
 * Wiring + calibration guide: see WIRING.md in the repo root.
 *
 * Protocol (one ASCII line per command, '\n' terminated, '\r' ignored):
 *   G:<GRIP>        move to grip, e.g. "G:PINCH"            -> "OK" | "ERR:<msg>"
 *   STOP            freeze ALL fingers where they are now    -> "OK"
 * USB Serial Monitor only (9600 baud, line ending "Newline") — calibration helpers:
 *   F:<0-4>:<deg>   move ONE finger to an angle (0=thumb 1=index 2=middle 3=ring 4=pinky)
 *   ANGLES          print current angle of every finger
 *
 * Servo + SoftwareSerial on the Uno:
 *   Servo uses Timer1 -> analogWrite() PWM is lost on D9/D10, but servo SIGNALS work on any pin (incl. D9).
 *   SoftwareSerial briefly disables interrupts (~1 ms per byte at 9600 baud), which can delay servo pulses
 *   => a small twitch only while a command is being received. No pin choice avoids that.
 *   If you see twitching that bothers you, set BT_ON_HARDWARE_SERIAL to 1 and move the HC-05 to D0/D1
 *   (see WIRING.md: you must unplug the HC-05 to upload, and the USB Serial Monitor is then shared).
 */
#include <Servo.h>

// ---------------- CONFIG (EDIT) ----------------
#define BT_ON_HARDWARE_SERIAL 0         // 0 = HC-05 on SoftwareSerial D10/D11 (default), 1 = HC-05 on D0/D1
const long BT_BAUD = 9600;              // HC-05 default data-mode baud. Must match src/config.ts SERIAL.baudRate

// SAFETY: leave false until you have finished the calibration checklist in WIRING.md.
// While false: servos are NOT powered at boot and G: commands are refused (only F: from USB works).
const bool CALIBRATED = false;

const uint8_t NUM_FINGERS = 5;          // thumb, index, middle, ring, pinky
const uint8_t SERVO_PINS[NUM_FINGERS]   = {3, 5, 6, 9, 12};
// Record your measured angles here (WIRING.md > Calibration). If a finger moves the wrong way, swap them.
const uint8_t OPEN_ANGLE[NUM_FINGERS]   = {90, 90, 90, 90, 90};
const uint8_t CLOSED_ANGLE[NUM_FINGERS] = {90, 90, 90, 90, 90};

// Grips: name + flexion % per finger (0 = open, 100 = closed). Names must match src/config.ts GRIPS.
struct Grip { const char* name; uint8_t flex[NUM_FINGERS]; };
const Grip GRIPS[] = {
  //            thumb index middle ring pinky
  {"OPEN",   {  0,    0,    0,    0,    0}},
  {"POWER",  {100,  100,  100,  100,  100}},
  {"PINCH",  { 70,   70,    0,    0,    0}},
  {"TRIPOD", { 70,   60,   60,  100,  100}},
  {"KEY",    { 50,  100,  100,  100,  100}},
  {"POINT",  {100,    0,  100,  100,  100}},
};
const uint8_t NUM_GRIPS = sizeof(GRIPS) / sizeof(GRIPS[0]);

const uint8_t STEP_DEG = 2;             // degrees per step (speed). Lower = gentler on tendons.
const uint16_t STEP_MS = 15;            // ms between steps
// ------------------------------------------------

#if BT_ON_HARDWARE_SERIAL
  #define BT Serial
#else
  #include <SoftwareSerial.h>
  SoftwareSerial btSoft(10, 11);        // RX = D10 (from HC-05 TXD), TX = D11 (to HC-05 RXD via divider)
  #define BT btSoft
#endif

Servo servos[NUM_FINGERS];
int current[NUM_FINGERS];
int target[NUM_FINGERS];
bool attached[NUM_FINGERS] = {false, false, false, false, false};
unsigned long lastStep = 0;

char btBuf[32];  uint8_t btLen = 0;
#if !BT_ON_HARDWARE_SERIAL
char usbBuf[32]; uint8_t usbLen = 0;
#endif

int angleFor(uint8_t finger, uint8_t flexPct) {
  return OPEN_ANGLE[finger] + ((long)(CLOSED_ANGLE[finger] - OPEN_ANGLE[finger]) * flexPct) / 100;
}

void attachFinger(uint8_t i) {
  if (attached[i]) return;
  servos[i].write(current[i]);          // set pulse BEFORE attach so it doesn't jump to 90°
  servos[i].attach(SERVO_PINS[i]);
  attached[i] = true;
}

/** STOP = freeze: every finger keeps its current position (servos stay powered, object stays held). */
void emergencyStop() {
  for (uint8_t i = 0; i < NUM_FINGERS; i++) target[i] = current[i];
}

void reply(Stream& out, const char* msg) { out.print(msg); out.print('\n'); }

void handleLine(char* line, Stream& out, bool fromUsb) {
  int n = strlen(line);
  while (n > 0 && (line[n - 1] == '\r' || line[n - 1] == ' ')) line[--n] = 0;
  if (n == 0) return;

  // STOP is checked first and always works.
  if (strcmp(line, "STOP") == 0) { emergencyStop(); reply(out, "OK"); return; }

  if (strncmp(line, "G:", 2) == 0) {
    if (!CALIBRATED) { reply(out, "ERR:not calibrated"); return; }
    for (uint8_t g = 0; g < NUM_GRIPS; g++) {
      if (strcmp(line + 2, GRIPS[g].name) == 0) {
        for (uint8_t i = 0; i < NUM_FINGERS; i++) { attachFinger(i); target[i] = angleFor(i, GRIPS[g].flex[i]); }
        reply(out, "OK");
        return;
      }
    }
    reply(out, "ERR:unknown grip");
    return;
  }

  if (fromUsb && strncmp(line, "F:", 2) == 0) {        // calibration: F:<finger>:<angle>
    int f = -1, a = -1;
    if (sscanf(line + 2, "%d:%d", &f, &a) == 2 && f >= 0 && f < NUM_FINGERS && a >= 0 && a <= 180) {
      if (!attached[f]) current[f] = a;                 // first move of an unattached finger: start there
      attachFinger(f);
      target[f] = a;
      reply(out, "OK");
    } else {
      reply(out, "ERR:use F:<0-4>:<0-180>");
    }
    return;
  }

  if (fromUsb && strcmp(line, "ANGLES") == 0) {
    for (uint8_t i = 0; i < NUM_FINGERS; i++) { out.print(i); out.print('='); out.print(current[i]); out.print(' '); }
    out.print('\n');
    return;
  }

  reply(out, "ERR:unknown command");
}

// Non-blocking line reader.
void pump(Stream& in, char* buf, uint8_t& len, uint8_t cap, bool fromUsb) {
  while (in.available()) {
    char c = in.read();
    if (c == '\n') { buf[len] = 0; handleLine(buf, in, fromUsb); len = 0; }
    else if (len < cap - 1) buf[len++] = c;
    else { len = 0; emergencyStop(); reply(in, "ERR:line too long"); }  // garbage -> fail safe
  }
}

void setup() {
#if BT_ON_HARDWARE_SERIAL
  Serial.begin(BT_BAUD);
#else
  Serial.begin(9600);
  btSoft.begin(BT_BAUD);
#endif
  for (uint8_t i = 0; i < NUM_FINGERS; i++) current[i] = target[i] = angleFor(i, 0);  // OPEN
  if (CALIBRATED) {
    for (uint8_t i = 0; i < NUM_FINGERS; i++) attachFinger(i);
    Serial.println(F("GripSense arm ready"));
  } else {
    Serial.println(F("GripSense: NOT CALIBRATED. Servos off. Use F:<finger>:<angle> (see WIRING.md)."));
  }
}

void loop() {
#if BT_ON_HARDWARE_SERIAL
  pump(Serial, btBuf, btLen, sizeof(btBuf), true);      // shared port: HC-05 and USB
#else
  pump(BT, btBuf, btLen, sizeof(btBuf), false);
  pump(Serial, usbBuf, usbLen, sizeof(usbBuf), true);
#endif

  if (millis() - lastStep >= STEP_MS) {
    lastStep = millis();
    for (uint8_t i = 0; i < NUM_FINGERS; i++) {
      if (!attached[i]) continue;
      int d = target[i] - current[i];
      if (d == 0) continue;
      current[i] += (d > 0) ? min(d, (int)STEP_DEG) : max(d, -(int)STEP_DEG);
      servos[i].write(current[i]);
    }
  }
}
