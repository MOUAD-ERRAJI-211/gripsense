/*
 * GripSense arm firmware: Arduino Uno + HC-05 (Bluetooth Classic SPP) + 5 servos (InMoov hand).
 * Wiring: see WIRING.md in the repo root.
 *
 * ONE FINGER AT A TIME (power-safe): with all 5 servos powered at once the hand misbehaves,
 * so every move is: write(angle) -> attach(pin) -> wait 600 ms -> detach(). Only one servo is
 * ever powered. Order per grip: fingers that OPEN first (thumb -> pinky), then fingers that
 * CLOSE (pinky -> thumb). The wait is non-blocking, so STOP is handled instantly, even mid-move.
 *
 * Protocol (one ASCII line per command, '\n' terminated, '\r' ignored), unchanged:
 *   G:<GRIP>        start moving to a grip, e.g. "G:PINCH"   -> "OK" | "ERR:<msg>"
 *   STOP            stop immediately: no further finger moves, the moving finger is released
 *                   where it is (fingers stay where they are)  -> "OK"
 * USB Serial Monitor only (9600 baud, line ending "Newline"):
 *   F:<0-4>:<deg>   move ONE finger (0=thumb 1=index 2=middle 3=ring 4=pinky) to 0..180
 *   ANGLES          print the last known angle of every finger ("?" = unknown)
 */
#include <Servo.h>

// ---------------- CONFIG (matches the real hand) ----------------
#define BT_ON_HARDWARE_SERIAL 0         // 0 = HC-05 on SoftwareSerial D10/D11 (default), 1 = HC-05 on D0/D1
const long BT_BAUD = 9600;              // HC-05 default. Must match src/config.ts SERIAL.baudRate

const uint8_t NUM_FINGERS = 5;          // 0 thumb, 1 index, 2 middle, 3 ring, 4 pinky
const uint8_t SERVO_PINS[NUM_FINGERS] = {3, 6, 9, 12, 5};   // thumb D3, index D6, middle D9, ring D12, pinky D5
const uint16_t MOVE_MS = 600;           // time one finger is powered for a move

// Grip angles in degrees: 0 = open, 180 = closed. Names must match src/config.ts GRIPS.
struct Grip { const char* name; uint8_t deg[NUM_FINGERS]; };
const Grip GRIPS[] = {
  //            thumb index middle ring pinky
  {"OPEN",   {   0,    0,    0,    0,    0}},
  {"POWER",  { 180,  180,  180,  180,  180}},
  {"PINCH",  { 130,  130,    0,    0,    0}},
  {"TRIPOD", { 130,  110,  110,  180,  180}},
  {"KEY",    {  90,  180,  180,  180,  180}},
  {"POINT",  { 180,    0,  180,  180,  180}},
};
const uint8_t NUM_GRIPS = sizeof(GRIPS) / sizeof(GRIPS[0]);
// ----------------------------------------------------------------

#if BT_ON_HARDWARE_SERIAL
  #define BT Serial
#else
  #include <SoftwareSerial.h>
  SoftwareSerial btSoft(10, 11);        // RX = D10 (from HC-05 TXD), TX = D11 (to HC-05 RXD via divider)
  #define BT btSoft
#endif

Servo servo;                            // one Servo object, re-attached to one finger at a time
int pos[NUM_FINGERS];                   // last known angle per finger
bool known[NUM_FINGERS] = {false, false, false, false, false};  // unknown at power-up

// Move queue (at most one entry per finger) + the move currently running.
uint8_t qFinger[NUM_FINGERS];
uint8_t qAngle[NUM_FINGERS];
uint8_t qLen = 0, qIdx = 0;
int activeFinger = -1;
uint8_t activeAngle = 0;
unsigned long activeSince = 0;

char btBuf[32];  uint8_t btLen = 0;
#if !BT_ON_HARDWARE_SERIAL
char usbBuf[32]; uint8_t usbLen = 0;
#endif

void reply(Stream& out, const char* msg) { out.print(msg); out.print('\n'); }

void startNextMove() {
  if (activeFinger >= 0 || qIdx >= qLen) return;
  uint8_t f = qFinger[qIdx];
  uint8_t a = qAngle[qIdx];
  qIdx++;
  servo.write(a);                       // set the pulse BEFORE attach: no jump toward 90°
  servo.attach(SERVO_PINS[f]);
  activeFinger = f;
  activeAngle = a;
  activeSince = millis();
}

void finishMoveIfDone() {
  if (activeFinger < 0 || millis() - activeSince < MOVE_MS) return;
  servo.detach();                       // power off this finger before the next one starts
  pos[activeFinger] = activeAngle;
  known[activeFinger] = true;
  activeFinger = -1;
}

/** STOP: drop all pending moves, release the moving finger where it is. */
void emergencyStop() {
  qLen = 0;
  qIdx = 0;
  if (activeFinger >= 0) {
    servo.detach();
    known[activeFinger] = false;        // stopped mid-move: exact angle unknown
    activeFinger = -1;
  }
}

/** Plan a grip: opening fingers first (thumb -> pinky), then closing fingers (pinky -> thumb). */
void planGrip(const Grip& g) {
  qLen = 0;
  qIdx = 0;
  int cur[NUM_FINGERS];
  bool curKnown[NUM_FINGERS];
  for (uint8_t f = 0; f < NUM_FINGERS; f++) {
    cur[f] = pos[f];
    curKnown[f] = known[f];
    if ((int)f == activeFinger) { cur[f] = activeAngle; curKnown[f] = true; }  // will finish there
  }
  // 1) fingers that open (target below current; unknown fingers going to 0)
  for (uint8_t f = 0; f < NUM_FINGERS; f++) {
    uint8_t t = g.deg[f];
    bool opens = curKnown[f] ? (t < cur[f]) : (t == 0);
    if (opens) { qFinger[qLen] = f; qAngle[qLen] = t; qLen++; }
  }
  // 2) fingers that close (target above current; unknown fingers going above 0)
  for (int f = NUM_FINGERS - 1; f >= 0; f--) {
    uint8_t t = g.deg[f];
    bool closes = curKnown[f] ? (t > cur[f]) : (t > 0);
    if (closes) { qFinger[qLen] = f; qAngle[qLen] = t; qLen++; }
  }
}

void handleLine(char* line, Stream& out, bool fromUsb) {
  int n = strlen(line);
  while (n > 0 && (line[n - 1] == '\r' || line[n - 1] == ' ')) line[--n] = 0;
  if (n == 0) return;

  // STOP is checked first and always works.
  if (strcmp(line, "STOP") == 0) { emergencyStop(); reply(out, "OK"); return; }

  if (strncmp(line, "G:", 2) == 0) {
    for (uint8_t g = 0; g < NUM_GRIPS; g++) {
      if (strcmp(line + 2, GRIPS[g].name) == 0) {
        planGrip(GRIPS[g]);             // replaces any pending moves; a running move finishes first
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
      qLen = 0; qIdx = 0;
      qFinger[0] = f; qAngle[0] = a; qLen = 1;
      reply(out, "OK");
    } else {
      reply(out, "ERR:use F:<0-4>:<0-180>");
    }
    return;
  }

  if (fromUsb && strcmp(line, "ANGLES") == 0) {
    for (uint8_t i = 0; i < NUM_FINGERS; i++) {
      out.print(i); out.print('=');
      if (known[i]) out.print(pos[i]); else out.print('?');
      out.print(' ');
    }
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
  for (uint8_t i = 0; i < NUM_FINGERS; i++) pos[i] = 0;
  // No servo is powered at boot. The first grip command moves every finger once (positions unknown).
  Serial.println(F("GripSense arm ready (one finger at a time)"));
}

void loop() {
#if BT_ON_HARDWARE_SERIAL
  pump(Serial, btBuf, btLen, sizeof(btBuf), true);      // shared port: HC-05 and USB
#else
  pump(BT, btBuf, btLen, sizeof(btBuf), false);
  pump(Serial, usbBuf, usbLen, sizeof(usbBuf), true);
#endif
  finishMoveIfDone();
  startNextMove();
}
