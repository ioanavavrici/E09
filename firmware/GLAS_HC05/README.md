# GLAS HC-05 firmware for Arduino Uno

This sketch adds HC-05 serial control and diagnostics to the QGPMaker Mecanum4WD
PS2 motor and servo behavior. The required motor-shield and PS2 controller
source files are included beside the sketch. Optional encoder and pin-change
interrupt sources are kept under `extras` and are not used by this sketch.

## Open and upload

1. If needed, install **Arduino AVR Boards** from the Arduino IDE Boards Manager.
2. Open `GLAS_HC05.ino` in the Arduino IDE.
3. Select **Arduino Uno** as the board and the UNO's COM port.
4. Upload the sketch.
5. Open Serial Monitor at **115200 baud** to see startup and PS2 connection
   status.

The sketch expects a QGPMaker motor shield and a compatible PS2 receiver. With
no PS2 receiver, it reports setup errors and keeps the motors stopped while it
retries the connection. Test with the wheels raised off the ground.
