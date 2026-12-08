/*
 * GLAS PS2-only firmware for Arduino Uno + QGPMaker Mecanum4WD shield.
 * The PS2 controller is the only drive input; D0/D1 are not used.
 */

#include <Wire.h>
#include <math.h>
#include "PS2X_lib.h"
#include "QGPMaker_MotorShield.h"

#define PS2_CLK  13
#define PS2_CMD  11
#define PS2_ATT  10
#define PS2_DAT  12

const int8_t MOTOR_DIR[4] = { 1, 1, 1, 1 };
const uint8_t SPEED_LEVELS[] = { 120, 180, 255 };
const int DEADZONE = 20;
const int RAMP_STEP = 25;
const unsigned long PS2_TIMEOUT_MS = 300;
const unsigned long LOOP_MS = 20;
const unsigned long PS2_RETRY_MS = 2000;

QGPMaker_MotorShield AFMS = QGPMaker_MotorShield();
QGPMaker_DCMotor *motors[4];
PS2X ps2x;

bool ps2Ok = false;
bool ps2HasFreshData = false;
uint8_t speedIdx = 1;
int current[4] = { 0, 0, 0, 0 };
int lastSent[4] = { 9999, 9999, 9999, 9999 };
unsigned long lastPs2Good = 0;
unsigned long lastLoop = 0;
unsigned long lastRetry = 0;

void sendMotor(uint8_t i, int value) {
  if (value == lastSent[i]) return;
  lastSent[i] = value;
  int v = value * MOTOR_DIR[i];
  if (v > 0) {
    motors[i]->setSpeed(v);
    motors[i]->run(FORWARD);
  } else if (v < 0) {
    motors[i]->setSpeed(-v);
    motors[i]->run(BACKWARD);
  } else {
    motors[i]->setSpeed(0);
    motors[i]->run(RELEASE);
  }
}

void driveMecanum(float vy, float vx, float w, uint8_t maxPwm) {
  float target[4];
  target[0] = vy + vx + w;
  target[1] = vy - vx + w;
  target[2] = vy + vx - w;
  target[3] = vy - vx - w;

  float largest = 1.0;
  for (uint8_t i = 0; i < 4; i++) {
    if (fabs(target[i]) > largest) largest = fabs(target[i]);
  }

  for (uint8_t i = 0; i < 4; i++) {
    int value = (int)(target[i] / largest * maxPwm);
    if (value > current[i] + RAMP_STEP) current[i] += RAMP_STEP;
    else if (value < current[i] - RAMP_STEP) current[i] -= RAMP_STEP;
    else current[i] = value;
    sendMotor(i, current[i]);
  }
}

float axis(byte raw, bool invert) {
  int value = (int)raw - 128;
  if (abs(value) < DEADZONE) return 0;
  float result = value > 0
    ? (float)(value - DEADZONE) / (127 - DEADZONE)
    : (float)(value + DEADZONE) / (128 - DEADZONE);
  if (result > 1) result = 1;
  if (result < -1) result = -1;
  return invert ? -result : result;
}

bool initPS2() {
  return ps2x.config_gamepad(PS2_CLK, PS2_CMD, PS2_ATT, PS2_DAT, false, false) == 0;
}

void setup() {
  AFMS.begin(1000);
  for (uint8_t i = 0; i < 4; i++) {
    motors[i] = AFMS.getMotor(i + 1);
    sendMotor(i, 0);
  }

  delay(300);
  ps2Ok = initPS2();
  lastLoop = millis();
  lastRetry = lastLoop;
}

void loop() {
  unsigned long now = millis();
  if (now - lastLoop < LOOP_MS) return;
  lastLoop = now;

  if ((!ps2Ok || !ps2HasFreshData) && now - lastRetry >= PS2_RETRY_MS) {
    lastRetry = now;
    ps2Ok = initPS2();
  }

  float pvy = 0;
  float pvx = 0;
  float pw = 0;
  bool ps2Link = false;
  bool brake = false;

  if (ps2Ok) {
    bool ok = ps2x.read_gamepad(false, 0);
    byte lx = ps2x.Analog(PSS_LX);
    byte ly = ps2x.Analog(PSS_LY);
    byte rx = ps2x.Analog(PSS_RX);
    bool garbage = (lx == 255 && ly == 255 && rx == 255)
      || (lx == 0 && ly == 0 && rx == 0);

    if (ok && !garbage) {
      lastPs2Good = now;
      ps2HasFreshData = true;
    }
    ps2Link = ps2HasFreshData && now - lastPs2Good < PS2_TIMEOUT_MS;

    if (ps2Link) {
      if (ps2x.ButtonPressed(PSB_TRIANGLE) && speedIdx < 2) speedIdx++;
      if (ps2x.ButtonPressed(PSB_CROSS) && speedIdx > 0) speedIdx--;
      brake = ps2x.Button(PSB_SQUARE);

      bool up = ps2x.Button(PSB_PAD_UP);
      bool down = ps2x.Button(PSB_PAD_DOWN);
      if (up || down) {
        pvy = up ? 1 : -1;
        if (ps2x.Button(PSB_L2)) pvx = -1;
        else if (ps2x.Button(PSB_R2)) pvx = 1;
      }
      if (ps2x.Button(PSB_PAD_LEFT)) pw = -1;
      if (ps2x.Button(PSB_PAD_RIGHT)) pw = 1;
      if (ps2x.Button(PSB_L1)) pvx = -1;
      if (ps2x.Button(PSB_R1)) pvx = 1;

      if (pvy == 0 && pvx == 0 && pw == 0) {
        pvy = axis(ly, true);
        pvx = axis(lx, false);
        pw = axis(rx, false);
      }
    } else if (ps2HasFreshData && now - lastPs2Good >= PS2_TIMEOUT_MS) {
      ps2HasFreshData = false;
      ps2Ok = false;
    }
  }

  if (brake) {
    for (uint8_t i = 0; i < 4; i++) {
      motors[i]->run(BRAKE);
      current[i] = 0;
      lastSent[i] = 9999;
    }
  } else if (ps2Link && (pvy != 0 || pvx != 0 || pw != 0)) {
    driveMecanum(pvy, pvx, pw, SPEED_LEVELS[speedIdx]);
  } else {
    driveMecanum(0, 0, 0, 0);
  }
}
