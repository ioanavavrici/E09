# GLAS · Gest, Lumină, Artefact, Sunet

GLAS is a museum companion centered on the Cucuteni vessel. It includes a profile-aware chat and mission, a separate Bucovina gallery, a phone camera/GPS page, sign-language recognition, and a 3D museum with surface placement in WebXR AR.

## Run the app

Install dependencies:

```powershell
npm install
python -m pip install -r requirements.txt
```

Start the Python service and Vite in separate terminals:

```powershell
python server.py
npm run dev
```

Open the HTTPS URL printed by Vite. The Python service stores the latest phone camera frame, sensor values, and shared museum state in memory; restarting it clears that demo data.

## Phone camera and location

Open `/rover` on the phone using the laptop's Vite HTTPS URL. Allow camera access, then press **Activează senzorii și GPS** to enable location and motion data. The phone sends camera frames and available sensor/GPS values to the Python service over the local Wi-Fi network. If the bridge is unavailable, the camera preview and QR scanning remain local to the phone.

## Rover controls

The rover is controlled only by the PS2 controller connected to the Arduino Uno. No NodeMCU, ESP Wi-Fi control API, or browser movement controls are used. Upload [the PS2-only sketch](./firmware/GLAS_PS2/ArduinoUno/ArduinoUno.ino) to the Uno; the controller uses CLK D13, CMD D11, ATT D10, and DAT D12. Arduino pins D0/D1 are unused, so USB upload and Serial Monitor are not blocked by an ESP connection.

Test with the wheels raised and keep the motor power switch accessible. The sketch retries PS2 initialization and stops the motors when controller input becomes stale.

## Museum and AR

Open `/museum` or use the **Muzeu AR** button. Cucuteni remains the main mission; the Bucovina gallery and its exhibit games are a separate collection. The camera preview and phone telemetry remain in the museum sidebar.

On a supported phone/browser, press **Mapează suprafața în AR**. Move the phone until the reticle appears on a detected surface, then tap the screen to place the selected 3D exhibit. The exhibit stays hidden until that explicit placement. WebXR AR requires HTTPS and browser support for `immersive-ar` and `hit-test`; it does not create shared anchors between separate devices.

To show an exhibit over the rover-camera image, open the museum camera card and press **Suprapune obiectul selectat**. On `/rover`, use **Pornește suprapunerea AR** and choose an object. This is a fixed 3D overlay on the video, not surface tracking: it will not stay attached to a real object or location as the camera moves.

## Sign-language mode

Choose **Gesturi** on the welcome screen and allow camera access. Hand and face processing runs locally in the browser using MediaPipe. The beginner panel can collect three personal examples each for **Da**, **Nu**, and **Mulțumesc!**; lower your hands after each recording, then save it. These samples are stored only in that browser's local storage and improve its template matching. MediaPipe models and WASM assets are stored under `public/mediapipe`.

## Checks

```powershell
npm run lint
npm run build
python -m unittest
```
