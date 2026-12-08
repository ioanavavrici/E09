import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import server


class BridgeHttpTests(unittest.TestCase):
    def setUp(self):
        with server.state_lock:
            server.museum_state.update({
                "perspective": "room",
                "selectedObject": "cucuteni-vase",
            })
            server.rover_telemetry.update({
                "sensors": {},
                "frameUpdatedAt": 0,
                "updatedAt": 0,
            })
            server.camera_frame = None
            server.bluetooth_state.update({
                "connected": False,
                "port": None,
                "device": None,
                "transport": None,
            })
            server.bluetooth_connection = None

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.GlasHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = "http://127.0.0.1:%s" % self.httpd.server_port

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=2)

    def request(self, path, payload=None):
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        request = Request(self.base_url + path, data=data)
        if data is not None:
            request.add_header("Content-Type", "application/json")
        try:
            with urlopen(request, timeout=2) as response:
                return response.status, json.loads(response.read())
        except HTTPError as error:
            return error.code, json.loads(error.read())

    def request_frame(self, path, frame=None, content_type="image/jpeg"):
        request = Request(self.base_url + path, data=frame)
        if frame is not None:
            request.add_header("Content-Type", content_type)
        try:
            with urlopen(request, timeout=2) as response:
                return response.status, response.headers.get("Content-Type"), response.read()
        except HTTPError as error:
            return error.code, error.headers.get("Content-Type"), error.read()

    def test_museum_view_and_telemetry_are_shared_via_http(self):
        status, result = self.request("/api/museum/state", {
            "perspective": "robot",
            "selectedObject": "museum-robot",
        })
        self.assertEqual(status, 200)
        self.assertEqual(result["perspective"], "robot")

        status, result = self.request("/api/museum/state")
        self.assertEqual(status, 200)
        self.assertEqual(result["selectedObject"], "museum-robot")

        status, result = self.request("/api/rover/telemetry", {
            "sensors": {"accelerationX": 1.5},
        })
        self.assertEqual(status, 200)

        status, result = self.request("/api/rover/telemetry")
        self.assertEqual(status, 200)
        self.assertEqual(result["sensors"]["accelerationX"], 1.5)

        frame = b"\xff\xd8demo-frame\xff\xd9"
        status, content_type, result = self.request_frame("/api/rover/frame", frame)
        self.assertEqual(status, 200)
        status, content_type, result = self.request_frame("/api/rover/frame?updatedAt=123")
        self.assertEqual(status, 200)
        self.assertEqual(content_type, "image/jpeg")
        self.assertEqual(result, frame)
        status, result = self.request("/api/rover/telemetry")
        self.assertGreater(result["frameUpdatedAt"], 0)

    def test_frame_endpoint_rejects_non_jpeg_content(self):
        status, _, _ = self.request_frame(
            "/api/rover/frame",
            b"not-a-jpeg",
            content_type="application/octet-stream",
        )
        self.assertEqual(status, 415)

    def test_frame_endpoint_rejects_truncated_jpeg(self):
        status, _, _ = self.request_frame("/api/rover/frame", b"\xff\xd8broken")
        self.assertEqual(status, 400)

    def test_motor_command_returns_firmware_acknowledgement(self):
        class FakeSerial:
            def __init__(self):
                self.written = []

            def write(self, data):
                self.written.append(data)

            def readline(self):
                return b"ACK:F\r\n"

        fake_serial = FakeSerial()
        with server.state_lock:
            server.bluetooth_connection = fake_serial
            server.bluetooth_state["connected"] = True
        status, result = self.request("/api/bluetooth/control", {"command": "F"})
        self.assertEqual(status, 200)
        self.assertTrue(result["acknowledged"])
        self.assertEqual(fake_serial.written, [b"F\n"])

    def test_motor_commands_require_an_active_bluetooth_connection(self):
        status, result = self.request("/api/bluetooth/control", {"command": "F"})
        self.assertEqual(status, 409)
        self.assertIn("roverul", result["error"])

    def test_wifi_rover_control_is_not_served_by_python_bridge(self):
        for path, payload in (
            ("/api/rover/connect", {"host": "172.20.10.10"}),
            ("/api/rover/control", {"command": "F"}),
            ("/api/rover/disconnect", {}),
        ):
            status, _ = self.request(path, payload)
            self.assertEqual(status, 404)

    def test_hc05_connect_requires_arduino_handshake(self):
        class FakeSerial:
            def __init__(self, response):
                self.response = response
                self.written = []
                self.closed = False

            def reset_input_buffer(self):
                pass

            def write(self, data):
                self.written.append(data)

            def readline(self):
                return self.response

            def close(self):
                self.closed = True

        selected_port = {
            "port": "COM11",
            "name": "HC-05 SPP Dev",
            "bluetooth": True,
        }

        connection = FakeSerial(b"PONG\r\n")
        with patch.object(server, "available_serial_ports", return_value=[selected_port]):
            with patch.object(server.serial, "Serial", return_value=connection) as serial_factory:
                status, result = self.request("/api/bluetooth/connect", {
                    "transport": "serial",
                    "port": "COM11",
                })

        self.assertEqual(status, 200)
        self.assertTrue(result["connected"])
        self.assertEqual(connection.written, [b"P\n"])
        serial_factory.assert_called_once_with(
            "COM11",
            9600,
            timeout=1.0,
            write_timeout=0.5,
        )

    def test_hc05_connect_fails_without_arduino_handshake(self):
        class FakeSerial:
            def __init__(self):
                self.written = []
                self.closed = False

            def reset_input_buffer(self):
                pass

            def write(self, data):
                self.written.append(data)

            def readline(self):
                return b""

            def close(self):
                self.closed = True

        connection = FakeSerial()
        selected_port = {
            "port": "COM11",
            "name": "HC-05 SPP Dev",
            "bluetooth": True,
        }
        with patch.object(server, "available_serial_ports", return_value=[selected_port]):
            with patch.object(server.serial, "Serial", return_value=connection):
                status, result = self.request("/api/bluetooth/connect", {
                    "transport": "serial",
                    "port": "COM11",
                })

        self.assertEqual(status, 502)
        self.assertIn("nu a răspuns", result["error"])
        self.assertEqual(connection.written, [b"P\n"])
        self.assertTrue(connection.closed)
        self.assertFalse(server.bluetooth_state["connected"])

    def test_museum_rejects_unknown_views(self):
        status, result = self.request("/api/museum/state", {"perspective": "outside"})
        self.assertEqual(status, 400)
        self.assertIn("Perspectiva", result["error"])

    def test_api_rejects_unexpected_json_types(self):
        status, _ = self.request("/api/bluetooth/control", {"command": ["F"]})
        self.assertEqual(status, 400)
        status, _ = self.request("/api/museum/state", {"selectedObject": []})
        self.assertEqual(status, 400)


class BridgeValidationTests(unittest.TestCase):
    def test_only_supported_motor_commands_are_accepted(self):
        for command in {"F", "B", "L", "R", "Q", "E", "S"}:
            self.assertIn(command, server.VALID_COMMANDS)
        self.assertNotIn("X", server.VALID_COMMANDS)
        self.assertNotIn("FORWARD", server.VALID_COMMANDS)

    def test_telemetry_keeps_only_numeric_known_sensors(self):
        sensors = server.valid_telemetry({
            "sensors": {
                "accelerationX": 1.25,
                "latitude": 44.4,
                "password": "discard",
                "speed": True,
            }
        })
        self.assertEqual(sensors, {"accelerationX": 1.25, "latitude": 44.4})

    def test_telemetry_ignores_unknown_sensor_values(self):
        sensors = server.valid_telemetry({
            "sensors": {"accelerationX": float("inf"), "longitude": "not-a-number"}
        })
        self.assertEqual(sensors, {})

    def test_museum_objects_are_allowlisted(self):
        self.assertIn("cucuteni-vase", server.VALID_OBJECTS)
        self.assertNotIn("../other-room", server.VALID_OBJECTS)


if __name__ == "__main__":
    unittest.main()
