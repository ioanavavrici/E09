# GLAS PS2-only Arduino firmware

The Arduino Uno drives the QGPMaker Mecanum4WD shield directly from the PS2 controller. There is no ESP, Wi-Fi, or serial movement-command path. Pins D0 and D1 remain free for USB upload and Serial Monitor.

## Upload

1. Open [ArduinoUno.ino](./ArduinoUno/ArduinoUno.ino) in Arduino IDE.
2. Select **Arduino Uno** and upload. The required PS2X and QGPMaker source files are beside the sketch.
3. Keep the wheels raised during the first test and check each motor's direction. If a motor is reversed, change its entry in `MOTOR_DIR` from `1` to `-1`.
4. Press MODE on the PS2 controller to enable analog mode.

## PS2 wiring

| PS2 receiver | Arduino Uno |
|---|---|
| CLK | D13 |
| CMD | D11 |
| ATT/SEL | D10 |
| DAT | D12 |
| GND | GND |
| VCC | Use the receiver's rated supply voltage |

Use the controller receiver and motor shield according to their voltage and power requirements. Do not power the motors from the Uno's 5 V pin.

## Controls

- Left stick: forward/back and strafe.
- Right stick horizontal: rotate.
- D-pad: forward/back or rotate; L1/R1 strafe.
- L2/R2 with D-pad up/down: diagonal movement.
- Triangle/Cross: speed up/down.
- Square: brake.

The sketch ramps motor speed and stops if valid PS2 input is lost. No Wi-Fi credentials or NodeMCU firmware are required.
