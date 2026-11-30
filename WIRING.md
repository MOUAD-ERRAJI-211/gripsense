# GripSense wiring, calibration and pairing

Hardware: **Arduino Uno + HC-05 + 5 servos** (InMoov hand, MG996R-class). Firmware: `firmware/gripsense_arm/gripsense_arm.ino`.

> ⚠️ Wire everything **with all power disconnected**. Double-check before powering up: a reversed servo supply or 5 V on the HC-05 RXD can destroy parts.

## 1. Pin table

| From | To (Arduino Uno) | Notes |
|---|---|---|
| Thumb servo signal (orange/yellow) | **D3** | finger index 0 |
| Index servo signal | **D6** | finger index 1 |
| Middle servo signal | **D9** | finger index 2 (fine for servos; only `analogWrite` PWM is lost on D9/D10) |
| Ring servo signal | **D12** | finger index 3 |
| Pinky servo signal | **D5** | finger index 4 |
| All servo **+** (red) | Servo supply **+5–6 V** | **never** the Uno 5V pin |
| All servo **−** (brown/black) | Servo supply **GND** | |
| HC-05 **VCC** | Uno **5V** | the HC-05 *breakout board* has a 3.3 V regulator (VCC range 3.6–6 V) |
| HC-05 **GND** | Uno **GND** | |
| HC-05 **TXD** | Uno **D10** | 3.3 V output, which the Uno reads as HIGH (no divider needed) |
| HC-05 **RXD** | Uno **D11 via voltage divider** | see below: RXD is 3.3 V logic |
| HC-05 **EN/KEY**, **STATE** | not connected | |
| Servo supply **GND** | Uno **GND** | **common ground is mandatory** |

### Voltage divider on HC-05 RXD (5 V → 3.3 V)

```
Uno D11 ──[ R1 = 1 kΩ ]──┬──► HC-05 RXD
                         │
                    [ R2 = 2 kΩ ]   (or two 1 kΩ in series)
                         │
Uno GND ─────────────────┴──────
```
V(RXD) = 5 V × 2k / (1k + 2k) = **3.33 V**. Swapping R1 and R2 gives 1.67 V and data won't get through.

## 2. Power

- **The firmware powers ONE servo at a time.** In testing, the hand misbehaved with all 5 servos attached at once (supply sag). So every move is `write(angle) → attach(pin) → 600 ms → detach()`, finger by finger: opening fingers first (thumb → pinky), then closing fingers (pinky → thumb). A full grip takes about 0.6 s per finger that has to move.
- The 5 servos run from a **separate 5–6 V supply rated at least 3 A**, which is enough for moving fingers. An MG996R can draw ~2.5 A **at stall**, though, and holding a grip against an object comes close to stall. If the Uno resets or the HC-05 drops out while gripping, use a **5–10 A** supply (e.g. a 6 V 10 A brick or a 2S LiPo through a 6 V UBEC).
- Put a **1000 µF (≥10 V) electrolytic capacitor** across the servo supply, near the servos (+ to +). It absorbs current spikes.
- **All grounds connected together:** servo supply GND, Uno GND, HC-05 GND.
- The Uno is powered by USB (laptop) or its barrel jack (7–12 V). The servo supply's + is **never** connected to the Uno's 5V pin.

## 3. Wiring diagram

```
                        ┌──────────────────────────────┐
   USB / 7-12V jack ───►│          ARDUINO UNO         │
                        │                              │
                        │ D3  ─────────────── thumb  S │
                        │ D6  ─────────────── index  S │
                        │ D9  ─────────────── middle S │
                        │ D12 ─────────────── ring   S │
                        │ D5  ─────────────── pinky  S │
                        │                              │
   ┌──── HC-05 ────┐    │                              │
   │ VCC ──────────┼────┤ 5V                           │
   │ GND ──────────┼──┬─┤ GND                          │
   │ TXD ──────────┼──┼─┤ D10  (SoftwareSerial RX)     │
   │ RXD ◄─┬─[1k]──┼──┼─┤ D11  (SoftwareSerial TX)     │
   │ EN  x │       │  │ └──────────────────────────────┘
   │ STATE x       │  │
   └───────┼───────┘  │
         [2k]         │         ┌──────────────────────┐
           │          │         │ SERVO SUPPLY 5-6 V    │
           └──────────┤         │ ≥3 A (5-10 A better)  │
                      │         │  +  ──┬──► all servo + (red)
                      │         │       ═╪═ 1000 µF
                      └─────────┼─ GND ─┴──► all servo − (brown)
                    COMMON GND  └──────────────────────┘
```

### If a servo twitches when commands arrive
SoftwareSerial switches interrupts off for ~1 ms per received byte, which can delay the Servo library's pulses. **No pin change fixes this.** Because only one servo is powered at a time (for 600 ms), this is rarely visible. If it bothers you:
1. Set `#define BT_ON_HARDWARE_SERIAL 1` in the sketch.
2. Move the HC-05 to **TXD → D0 (RX)** and **RXD → divider → D1 (TX)**.
3. **Unplug the HC-05's TXD wire every time you upload**, otherwise the upload fails. The USB Serial Monitor then shares the line with the HC-05.

## 4. Angles and testing

All angles are **0 = open, 180 = closed** for every finger, and are set in the `GRIPS` table at the top of the `.ino`. These are the tested values:

| Grip | Thumb | Index | Middle | Ring | Pinky |
|---|---|---|---|---|---|
| OPEN | 0 | 0 | 0 | 0 | 0 |
| POWER | 180 | 180 | 180 | 180 | 180 |
| PINCH | 130 | 130 | 0 | 0 | 0 |
| TRIPOD | 130 | 110 | 110 | 180 | 180 |
| KEY | 90 | 180 | 180 | 180 | 180 |
| POINT | 180 | 0 | 180 | 180 | 180 |

Test checklist (Serial Monitor: 9600 baud, line ending **Newline**):
1. ☐ Upload the sketch. You should see `GripSense arm ready (one finger at a time)`.
2. ☐ Turn on the servo supply.
3. ☐ **One finger alone:** `F:1:30` → the index moves, then is released after 600 ms. Repeat for each finger (`0`=thumb … `4`=pinky) **in small steps first**, so the InMoov tendon lines don't snap. `ANGLES` prints the last known angles (`?` = unknown).
4. ☐ **Grips:** `G:OPEN`, `G:POWER`, `G:PINCH`, `G:TRIPOD`, `G:KEY`, `G:POINT`. Watch the order: opening fingers thumb → pinky, then closing fingers pinky → thumb.
5. ☐ **STOP:** send `G:POWER` then `STOP` right away. No further finger moves, and the moving finger is released where it is.
6. ☐ If a grip strains a finger, lower that finger's angle in `GRIPS`, and update `FLEX` in `src/ui/hand.ts` (angle / 180) so the on-screen hand matches.

## 5. Pairing the HC-05

The HC-05's LED **blinks fast** when unpaired or not connected, and does a **slow double blink** when an app is connected. Default name `HC-05`, PIN **1234** (some modules use **0000**).

### Windows 10/11 (laptop)
1. Settings → **Bluetooth & devices** → **Add device** → **Bluetooth** → choose **HC-05** → PIN `1234` (or `0000`).
2. Settings → Bluetooth & devices → **More Bluetooth settings** → tab **COM Ports**. Two ports are listed for HC-05. Use the **Outgoing** one.
3. In GripSense: ⚙️ Settings → untick **Mock arm** → *Web Serial* → **Connect arm** → pick that COM port (or the HC-05 entry, if Chrome lists it directly over Bluetooth).

### Android phone
1. Settings → **Connected devices** → **Pair new device** → **HC-05** → PIN `1234` (or `0000`).
2. Update **Chrome** from the Play Store.
3. Open the app's **HTTPS** Firebase Hosting URL (`https://<project-id>.web.app`). Web Serial needs a secure context, so a `http://192.168…` dev URL will not work.
4. ⚙️ Settings → untick **Mock arm** → *Web Serial* → **Connect arm** → choose **HC-05** in the picker.

### Troubleshooting
- **HC-05 not in the picker:** pair it in the OS first, make sure no other app or device is connected to it (only one connection at a time), and update Chrome.
- **Connects but nothing moves:** check the servo supply and common ground, the voltage divider direction, and the baud rate (9600 on both sides). Watch "Last reply" in the app: `ERR:not calibrated` means step 4 isn't finished.
- **Uno resets when fingers close:** the servo supply is too weak or the grounds aren't shared. See *Power*.
