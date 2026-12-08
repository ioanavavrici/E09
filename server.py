import json
import logging
import math
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

try:
    import serial
    from serial.tools import list_ports
except ImportError:
    serial = None
    list_ports = None

SERIAL_ERRORS = (OSError,) + ((serial.SerialException,) if serial else ())

HOST = "127.0.0.1"
PORT = 8787
VALID_COMMANDS = {"F", "B", "L", "R", "Q", "E", "S"}
VALID_OBJECTS = {"cucuteni-vase", "museum-robot", "artifact-orb"}
MAX_BODY_BYTES = 500_000
MAX_FRAME_BYTES = 150_000

state_lock = threading.Lock()
connection_io_lock = threading.Lock()
bluetooth_connection = None
bluetooth_state = {
    "connected": False,
    "port": None,
    "device": None,
    "transport": None,
    "updatedAt": 0,
}
museum_state = {
    "perspective": "room",
    "selectedObject": "cucuteni-vase",
    "updatedAt": int(time.time() * 1000),
}
rover_telemetry = {
    "sensors": {},
    "frameUpdatedAt": 0,
    "updatedAt": 0,
}
camera_frame = None

logger = logging.getLogger("glas.bridge")


def available_serial_ports():
    if list_ports is None:
        raise RuntimeError("Instalează dependențele Python din requirements.txt.")
    return [
        {
            "port": item.device,
            "name": item.description or item.device,
            "bluetooth": any(
                marker in (item.description or "").lower()
                for marker in ("bluetooth", "hc-05", "hc05")
            ),
        }
        for item in list_ports.comports()
    ]


def valid_telemetry(payload):
    sensors = payload.get("sensors", {})
    if not isinstance(sensors, dict):
        raise ValueError("Câmpul sensors trebuie să fie un obiect.")

    clean_sensors = {}
    allowed_sensor_names = {
        "accelerationX",
        "accelerationY",
        "accelerationZ",
        "rotationAlpha",
        "rotationBeta",
        "rotationGamma",
        "latitude",
        "longitude",
        "accuracy",
        "heading",
        "speed",
    }
    for key, value in sensors.items():
        if key not in allowed_sensor_names:
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            continue
        clean_sensors[key] = value

    return clean_sensors


class GlasHandler(BaseHTTPRequestHandler):
    server_version = "GLASBridge/1.0"

    def log_message(self, format_string, *args):
        if urlsplit(self.path).path in {"/api/rover/frame", "/api/rover/telemetry"}:
            return
        logger.info("%s - %s", self.address_string(), format_string % args)

    def send_json(self, status, payload):
        if status >= 400:
            detail = payload.get("error") if isinstance(payload, dict) else None
            logger.warning(
                "HTTP %s %s from %s: %s",
                status,
                urlsplit(self.path).path,
                self.address_string(),
                detail or "cererea a fost respinsă",
            )
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_frame(self, frame):
        self.send_response(200)
        self.send_header("Content-Type", "image/jpeg")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(frame)))
        self.end_headers()
        self.wfile.write(frame)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise ValueError("Lungime de mesaj invalidă.") from error
        if length < 0 or length > MAX_BODY_BYTES:
            raise ValueError("Mesaj prea mare.")
        try:
            return json.loads(self.rfile.read(length) or b"{}")
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise ValueError("Corpul cererii trebuie să fie JSON valid.") from error

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/bluetooth/devices":
            try:
                return self.send_json(200, {"devices": available_serial_ports()})
            except RuntimeError as error:
                return self.send_json(503, {"error": str(error)})
            except OSError as error:
                return self.send_json(500, {"error": "Nu am putut enumera porturile: " + str(error)})

        if path == "/api/bluetooth/status":
            with state_lock:
                return self.send_json(200, dict(bluetooth_state))

        if path == "/api/museum/state":
            with state_lock:
                return self.send_json(200, dict(museum_state))

        if path == "/api/rover/telemetry":
            with state_lock:
                return self.send_json(200, dict(rover_telemetry))

        if path == "/api/rover/frame":
            with state_lock:
                frame = camera_frame
            if frame is None:
                return self.send_json(404, {"error": "Încă nu a fost primit un cadru de la rover."})
            return self.send_frame(frame)

        if path == "/health":
            return self.send_json(200, {"ok": True})

        return self.send_json(404, {"error": "Ruta nu există."})

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/rover/frame":
            return self.update_camera_frame()

        try:
            payload = self.read_json()
        except ValueError as error:
            return self.send_json(400, {"error": str(error)})

        if not isinstance(payload, dict):
            return self.send_json(400, {"error": "Corpul cererii trebuie să fie un obiect."})

        if path == "/api/bluetooth/connect":
            return self.connect_bluetooth(payload)
        if path == "/api/bluetooth/disconnect":
            return self.disconnect_bluetooth()
        if path == "/api/bluetooth/control":
            return self.control_bluetooth(payload)
        if path == "/api/museum/state":
            return self.update_museum(payload)
        if path == "/api/rover/telemetry":
            return self.update_telemetry(payload)

        return self.send_json(404, {"error": "Ruta nu există."})

    def connect_bluetooth(self, payload):
        global bluetooth_connection

        global_port = payload.get("port")
        if not isinstance(global_port, str) or not global_port:
            return self.send_json(400, {"error": "Alege un port Bluetooth serial."})
        if serial is None:
            return self.send_json(503, {"error": "Instalează dependențele Python din requirements.txt."})

        try:
            devices = available_serial_ports()
        except (RuntimeError, OSError) as error:
            return self.send_json(503, {"error": str(error)})
        selected = next((item for item in devices if item["port"] == global_port), None)
        if selected is None:
            return self.send_json(404, {"error": "Portul nu mai este disponibil. Reîmprospătează lista."})

        connection = None
        try:
            connection = serial.Serial(global_port, 9600, timeout=1.0, write_timeout=0.5)
            connection.reset_input_buffer()
            connection.write(b"P\n")
            response = connection.readline().decode("ascii", errors="replace").strip()
        except (OSError, serial.SerialException) as error:
            if connection is not None:
                try:
                    connection.close()
                except (OSError, serial.SerialException) as close_error:
                    print("Could not close failed HC-05 connection: %s" % close_error)
            return self.send_json(502, {"error": "Conectarea la port a eșuat: " + str(error)})

        if response != "PONG":
            connection.close()
            return self.send_json(502, {
                "error": "Portul COM s-a deschis, dar Arduino Uno nu a răspuns la testul Bluetooth. Verifică sketch-ul HC-05, legăturile D8/D9, GND-ul comun și portul COM Outgoing."
            })

        with connection_io_lock:
            with state_lock:
                old_connection = bluetooth_connection
                bluetooth_connection = connection
                bluetooth_state.update({
                    "connected": True,
                    "port": global_port,
                    "device": selected["name"],
                    "transport": "serial",
                    "updatedAt": int(time.time() * 1000),
                })
            self.close_control_connection(old_connection)
        return self.send_json(200, dict(bluetooth_state))

    def close_control_connection(self, connection):
        if connection is None:
            return
        try:
            connection.write(b"S\n")
        except SERIAL_ERRORS:
            pass
        try:
            connection.close()
        except OSError:
            pass

    def disconnect_bluetooth(self):
        global bluetooth_connection
        with connection_io_lock:
            with state_lock:
                serial_connection = bluetooth_connection
                bluetooth_connection = None
                bluetooth_state.update({
                    "connected": False,
                    "port": None,
                    "device": None,
                    "transport": None,
                    "updatedAt": int(time.time() * 1000),
                })
            failed_to_stop = False
            if serial_connection is not None:
                try:
                    serial_connection.write(b"S\n")
                except SERIAL_ERRORS:
                    failed_to_stop = True
                finally:
                    serial_connection.close()
        if failed_to_stop:
            return self.send_json(502, {"error": "Conexiunea s-a închis înainte de confirmarea STOP; verifică roverul."})
        return self.send_json(200, dict(bluetooth_state))

    def control_bluetooth(self, payload):
        command = payload.get("command")
        if not isinstance(command, str) or command not in VALID_COMMANDS:
            return self.send_json(400, {"error": "Comandă necunoscută."})
        with connection_io_lock:
            with state_lock:
                connection = bluetooth_connection
                connected = bluetooth_state["connected"]
            if not connected or connection is None:
                return self.send_json(409, {"error": "Conectează mai întâi roverul."})
            try:
                connection.write((command + "\n").encode("ascii"))
                response = connection.readline().decode("ascii", errors="replace").strip()
            except SERIAL_ERRORS as error:
                logger.warning("Eroare la trimiterea comenzii %s către rover: %s", command, error)
                return self.send_json(502, {"error": "Trimiterea comenzii a eșuat: " + str(error)})
        expected_ack = "ACK:" + command
        if response and response != expected_ack:
            return self.send_json(502, {
                "error": "Arduino a răspuns neașteptat: " + response,
                "command": command,
            })
        return self.send_json(200, {
            "ok": True,
            "command": command,
            "acknowledged": response == expected_ack,
            "response": response or None,
        })

    def update_museum(self, payload):
        perspective = payload.get("perspective")
        selected_object = payload.get("selectedObject")
        if perspective is not None and (
            not isinstance(perspective, str) or perspective not in {"room", "robot"}
        ):
            return self.send_json(400, {"error": "Perspectiva trebuie să fie room sau robot."})
        if selected_object is not None and (
            not isinstance(selected_object, str) or selected_object not in VALID_OBJECTS
        ):
            return self.send_json(400, {"error": "Obiectul selectat nu există în muzeu."})

        with state_lock:
            if perspective is not None:
                museum_state["perspective"] = perspective
            if selected_object is not None:
                museum_state["selectedObject"] = selected_object
            museum_state["updatedAt"] = int(time.time() * 1000)
            return self.send_json(200, dict(museum_state))

    def update_telemetry(self, payload):
        try:
            sensors = valid_telemetry(payload)
        except ValueError as error:
            return self.send_json(400, {"error": str(error)})

        with state_lock:
            rover_telemetry["sensors"] = sensors
            rover_telemetry["updatedAt"] = int(time.time() * 1000)
            return self.send_json(200, {"ok": True, "updatedAt": rover_telemetry["updatedAt"]})

    def update_camera_frame(self):
        global camera_frame
        content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        if content_type != "image/jpeg":
            return self.send_json(415, {"error": "Cadrul trebuie trimis cu Content-Type image/jpeg."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.send_json(400, {"error": "Lungime de cadru invalidă."})
        if length < 4 or length > MAX_FRAME_BYTES:
            return self.send_json(413, {"error": "Cadrul JPEG este gol sau depășește limita de 150 KB."})
        frame = self.rfile.read(length)
        if len(frame) != length or not frame.startswith(b"\xff\xd8") or not frame.endswith(b"\xff\xd9"):
            return self.send_json(400, {"error": "Cadrul primit nu este un JPEG complet."})

        updated_at = int(time.time() * 1000)
        with state_lock:
            camera_frame = frame
            rover_telemetry["frameUpdatedAt"] = updated_at
            rover_telemetry["updatedAt"] = updated_at
        return self.send_json(200, {"ok": True, "updatedAt": updated_at})


def main():
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    server = ThreadingHTTPServer((HOST, PORT), GlasHandler)
    logger.info("GLAS bridge listening on http://%s:%s", HOST, PORT)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logger.info("Stopping GLAS bridge.")
    finally:
        server.server_close()
        if bluetooth_connection is not None:
            try:
                bluetooth_connection.write(b"S\n")
                bluetooth_connection.close()
            except SERIAL_ERRORS as error:
                logger.warning("Could not stop the rover cleanly: %s", error)


if __name__ == "__main__":
    main()
