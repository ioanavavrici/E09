#include <Wire.h>
#include <SoftwareSerial.h>
#include "PS2X_lib.h"
#include "QGPMaker_MotorShield.h"

QGPMaker_MotorShield AFMS = QGPMaker_MotorShield();
PS2X ps2x;
SoftwareSerial bluetooth(8, 9); // Arduino RX, TX
c:\Users\Student\Pictures\25h2626\ESP32_Wifi_Control2.ino
const uint8_t PS2_CLOCK_PIN = 13;
const uint8_t PS2_COMMAND_PIN = 11;
const uint8_t PS2_ATTENTION_PIN = 10;
const uint8_t PS2_DATA_PIN = 12;
const uint8_t HC05_STATE_PIN = 7;
const uint8_t DEBUG_LED_PIN = 6;
const bool USE_HC05_STATE_PIN = false;c:\Users\Student\Pictures\25h2626\Masina_Mecanum.ino
const unsigned long PS2_RETRY_INTERVAL_MS = 2000;
const unsigned long BLUETOOTH_COMMAND_TIMEOUT_MS = 650;
const unsigned long LOG_INTERVAL_MS = 3000;

bool ps2Connected = false;
bool bluetoothManualMode = false;
bool lastBluetoothLinkState = false;
unsigned long nextPs2Attempt = 0;
unsigned long lastBluetoothCommand = 0;
unsigned long nextLogAt = 0;

const uint8_t ARM_MIN[] = {10, 10, 40, 10};
const uint8_t ARM_MAX[] = {170, 140, 170, 102};

QGPMaker_Servo *Servo1 = AFMS.getServo(0);
QGPMaker_Servo *Servo2 = AFMS.getServo(1);
QGPMaker_Servo *Servo3 = AFMS.getServo(2);
QGPMaker_Servo *Servo4 = AFMS.getServo(3);
QGPMaker_DCMotor *DCMotor_1 = AFMS.getMotor(1);
QGPMaker_DCMotor *DCMotor_2 = AFMS.getMotor(2);
QGPMaker_DCMotor *DCMotor_3 = AFMS.getMotor(3);
QGPMaker_DCMotor *DCMotor_4 = AFMS.getMotor(4);

void setAllMotors(uint8_t speed, uint8_t direction) {
  DCMotor_1->setSpeed(speed);
  DCMotor_1->run(direction);
  DCMotor_2->setSpeed(speed);
  DCMotor_2->run(direction);
  DCMotor_3->setSpeed(speed);
  DCMotor_3->run(direction);
  DCMotor_4->setSpeed(speed);
  DCMotor_4->run(direction);
}

void forward() {
  setAllMotors(200, FORWARD);
}

void backward() {
  setAllMotors(200, BACKWARD);
}

void turnLeft() {
  DCMotor_1->setSpeed(200);
  DCMotor_1->run(BACKWARD);
  DCMotor_2->setSpeed(200);
  DCMotor_2->run(BACKWARD);
  DCMotor_3->setSpeed(200);
  DCMotor_3->run(FORWARD);
  DCMotor_4->setSpeed(200);
  DCMotor_4->run(FORWARD);
}

void turnRight() {
  DCMotor_1->setSpeed(200);
  DCMotor_1->run(FORWARD);
  DCMotor_2->setSpeed(200);
  DCMotor_2->run(FORWARD);
  DCMotor_3->setSpeed(200);
  DCMotor_3->run(BACKWARD);
  DCMotor_4->setSpeed(200);
  DCMotor_4->run(BACKWARD);
}

void moveLeft() {
  DCMotor_1->setSpeed(200);
  DCMotor_1->run(BACKWARD);
  DCMotor_2->setSpeed(200);
  DCMotor_2->run(FORWARD);
  DCMotor_3->setSpeed(200);
  DCMotor_3->run(BACKWARD);
  DCMotor_4->setSpeed(200);
  DCMotor_4->run(FORWARD);
}

void moveRight() {
  DCMotor_1->setSpeed(200);
  DCMotor_1->run(FORWARD);
  DCMotor_2->setSpeed(200);
  DCMotor_2->run(BACKWARD);
  DCMotor_3->setSpeed(200);
  DCMotor_3->run(FORWARD);
  DCMotor_4->setSpeed(200);
  DCMotor_4->run(BACKWARD);
}

void stopMoving() {
  DCMotor_1->setSpeed(0);
  DCMotor_1->run(RELEASE);
  DCMotor_2->setSpeed(0);
  DCMotor_2->run(RELEASE);
  DCMotor_3->setSpeed(0);
  DCMotor_3->run(RELEASE);
  DCMotor_4->setSpeed(0);
  DCMotor_4->run(RELEASE);
}

bool handleBluetoothCommand(char command) {
  switch (command) {
    case 'F': forward(); return true;
    case 'B': backward(); return true;
    case 'L': turnLeft(); return true;
    case 'R': turnRight(); return true;
    case 'Q': moveLeft(); return true;
    case 'E': moveRight(); return true;
    case 'S': stopMoving(); return true;
    default: return false;
  }
}

void logBluetoothCommand(char command, bool accepted) {
  Serial.print(F("HC05 RX: "));
  Serial.print(command);
  if (!accepted) {
    Serial.println(F(" (invalid; motors unchanged)"));
    bluetooth.print(F("ERR:"));
    bluetooth.println(command);
    return;
  }

  Serial.println(F(" (accepted)"));
  bluetooth.print(F("ACK:"));
  bluetooth.println(command);
}

void readBluetooth() {
  while (bluetooth.available() > 0) {
    const char command = (char)bluetooth.read();
    if (command == '\r' || command == '\n') continue;

    if (command == 'P') {
      Serial.println(F("HC-05 Bluetooth link confirmed: GLAS handshake received."));
      bluetooth.println(F("PONG"));
      continue;
    }

    const bool accepted = handleBluetoothCommand(command);
    logBluetoothCommand(command, accepted);
    if (accepted) {
      bluetoothManualMode = true;
      lastBluetoothCommand = millis();
    }
  }
}

void logStatus() {
  const bool statePinConnected = USE_HC05_STATE_PIN && digitalRead(HC05_STATE_PIN) == HIGH;
  if (USE_HC05_STATE_PIN && statePinConnected != lastBluetoothLinkState) {
    lastBluetoothLinkState = statePinConnected;
    Serial.print(F("HC05 STATE pin: "));
    Serial.println(statePinConnected ? F("HIGH (usually paired/connected)") : F("LOW (not connected)"));
  }

  if ((long)(millis() - nextLogAt) >= 0) {
    nextLogAt = millis() + LOG_INTERVAL_MS;
    Serial.print(F("Status | HC05 UART=9600 | STATE="));
    Serial.print(USE_HC05_STATE_PIN ? (statePinConnected ? F("HIGH") : F("LOW")) : F("unwired"));
    Serial.print(F(" | PS2="));
    Serial.print(ps2Connected ? F("connected") : F("not connected"));
    Serial.print(F(" | control="));
    Serial.println(bluetoothManualMode ? F("Bluetooth") : F("PS2"));
  }

  digitalWrite(DEBUG_LED_PIN, USE_HC05_STATE_PIN && statePinConnected
    ? HIGH
    : ((millis() / 500) % 2));
}

void connectPS2Controller() {
  Serial.println(F("Searching for PS2 controller..."));
  const uint8_t error = ps2x.config_gamepad(
    PS2_CLOCK_PIN,
    PS2_COMMAND_PIN,
    PS2_ATTENTION_PIN,
    PS2_DATA_PIN,
    true,
    true
  );

  ps2Connected = (error == 0);
  if (!ps2Connected) {
    Serial.print(F("PS2 setup failed, error "));
    Serial.println(error);
    nextPs2Attempt = millis() + PS2_RETRY_INTERVAL_MS;
    return;
  }

  Serial.println(F("PS2 controller connected."));
  Servo1->writeServo(90);
  Servo2->writeServo(90);
  Servo3->writeServo(90);
  Servo4->writeServo(60);
}

void movePs2Motors() {
  if (ps2x.Button(PSB_PAD_UP)) {
    if (ps2x.Button(PSB_L2)) {
      DCMotor_2->setSpeed(200);
      DCMotor_2->run(FORWARD);
      DCMotor_4->setSpeed(200);
      DCMotor_4->run(FORWARD);
    } else if (ps2x.Button(PSB_R2)) {
      DCMotor_1->setSpeed(200);
      DCMotor_1->run(FORWARD);
      DCMotor_3->setSpeed(200);
      DCMotor_3->run(FORWARD);
    } else {
      forward();
    }
  } else if (ps2x.Button(PSB_PAD_DOWN)) {
    if (ps2x.Button(PSB_L2)) {
      DCMotor_2->setSpeed(200);
      DCMotor_2->run(BACKWARD);
      DCMotor_4->setSpeed(200);
      DCMotor_4->run(BACKWARD);
    } else if (ps2x.Button(PSB_R2)) {
      DCMotor_1->setSpeed(200);
      DCMotor_1->run(BACKWARD);
      DCMotor_3->setSpeed(200);
      DCMotor_3->run(BACKWARD);
    } else {
      backward();
    }
  } else if (ps2x.Button(PSB_PAD_LEFT)) {
    turnLeft();
  } else if (ps2x.Button(PSB_PAD_RIGHT)) {
    turnRight();
  } else if (ps2x.Button(PSB_L1)) {
    moveLeft();
  } else if (ps2x.Button(PSB_R1)) {
    moveRight();
  } else {
    stopMoving();
  }
}

void movePs2Servos() {
  if (ps2x.Button(PSB_CROSS)) {
    ps2x.read_gamepad(true, 200);
    delay(300);
    ps2x.read_gamepad(false, 0);
  }

  if (ps2x.Analog(PSS_LX) > 240 && Servo1->readDegrees() > ARM_MIN[0]) {
    Servo1->writeServo(Servo1->readDegrees() - 1);
  } else if (ps2x.Analog(PSS_LX) < 10 && Servo1->readDegrees() < ARM_MAX[0]) {
    Servo1->writeServo(Servo1->readDegrees() + 1);
  }
  if (ps2x.Analog(PSS_LY) > 240 && Servo2->readDegrees() > ARM_MIN[1]) {
    Servo2->writeServo(Servo2->readDegrees() - 1);
  } else if (ps2x.Analog(PSS_LY) < 10 && Servo2->readDegrees() < ARM_MAX[1]) {
    Servo2->writeServo(Servo2->readDegrees() + 1);
  }
  if (ps2x.Analog(PSS_RY) > 240 && Servo3->readDegrees() > ARM_MIN[2]) {
    Servo3->writeServo(Servo3->readDegrees() - 1);
  } else if (ps2x.Analog(PSS_RY) < 10 && Servo3->readDegrees() < ARM_MAX[2]) {
    Servo3->writeServo(Servo3->readDegrees() + 1);
  }
  if (ps2x.Analog(PSS_RX) > 240 && Servo4->readDegrees() > ARM_MIN[3]) {
    Servo4->writeServo(Servo4->readDegrees() - 1);
  } else if (ps2x.Analog(PSS_RX) < 10 && Servo4->readDegrees() < ARM_MAX[3]) {
    Servo4->writeServo(Servo4->readDegrees() + 1);
  }
}

void setup() {
  Serial.begin(115200);
  bluetooth.begin(9600);
  if (USE_HC05_STATE_PIN) pinMode(HC05_STATE_PIN, INPUT);
  pinMode(DEBUG_LED_PIN, OUTPUT);
  digitalWrite(DEBUG_LED_PIN, LOW);
  Serial.println(F("GLAS Mecanum4WD with HC-05 starting."));
  Serial.println(F("Diagnostics: USB Serial Monitor 115200 baud."));
  Serial.println(F("HC05 UART: 9600 baud, Arduino RX=D8/TX=D9."));
  Serial.println(F("Optional HC05 STATE: wire module STATE to D7 and set USE_HC05_STATE_PIN=true."));
  Serial.println(F("Optional debug LED: D6 through 220-330 ohm resistor to GND."));
  Serial.println(F("Commands: F B L R Q E S; received commands will return ACK over HC05."));
  Serial.println(F("Browser connection check: P -> PONG over HC05."));

  AFMS.begin(50);
  stopMoving();
  Serial.println(F("Motor shield initialized; motors released."));
  connectPS2Controller();
}

void loop() {
  readBluetooth();
  logStatus();

  if (bluetoothManualMode) {
    if (millis() - lastBluetoothCommand >= BLUETOOTH_COMMAND_TIMEOUT_MS) {
      stopMoving();
      bluetoothManualMode = false;
      Serial.println(F("Bluetooth command timeout: motors STOP; PS2 control resumes."));
    } else {
      delay(5);
      return;
    }
  }

  if (!ps2Connected) {
    stopMoving();
    if ((long)(millis() - nextPs2Attempt) >= 0) {
      connectPS2Controller();
    }
    delay(10);
    return;
  }

  ps2x.read_gamepad(false, 0);
  movePs2Motors();
  movePs2Servos();
  delay(2);
}
