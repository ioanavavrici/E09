# Contract Hardware & Sesiune GLAS (E09)

Acest document descrie contractul dintre **Tableta vizitatorului (`/`)**, **Serverul de sesiune (`glas-session.js`)**, **Telefonul de pe rover (`/rover`)** și **Mașinuța fizică (`rover-hardware.js`)**.

---

## 1. Unde se conectează codul mașinuței

Toată logica de comunicare cu hardware-ul este izolată în [`rover-hardware.js`](./rover-hardware.js). Interfața React (`App.jsx`, `Rover.jsx`, `useGlasSession.js`) nu vorbește niciodată direct cu motoarele — trimite doar destinația către server și afișează starea primită.

Ai două moduri simple de conectare:

1. **Mod `external` (recomandat pentru ESP32 / Raspberry Pi / script Python pe laptop):**
   Pornește serverul cu variabila de mediu:
   ```powershell
   $env:GLAS_HARDWARE_MODE="external"; npm run dev
   ```
   În acest mod simulatorul este oprit. Mașinuța face polling pe `GET /api/rover/command` și raportează starea pe `POST /api/rover/state`.

2. **Mod `webhook` (dacă mașinuța ascultă direct pe un URL HTTP):**
   ```powershell
   $env:GLAS_HARDWARE_MODE="webhook"; $env:GLAS_ROVER_URL="http://192.168.x.x:8000/move"; npm run dev
   ```
   Sau modifică direct funcția `dispatchMove(command)` din [`rover-hardware.js`](./rover-hardware.js) pentru Serial / WebSocket / MQTT, fără să atingi UI-ul.

> Implicit (`GLAS_HARDWARE_MODE` nesetat), serverul rulează în modul **`simulator`**, marcat vizibil în UI ca **`SIMULARE DEPLASARE`**: după ~1.2s de la `requested`, simulatorul trece comanda în `in_transit`. Confirmarea sosirii (`arrived`) rămâne la camera de pe `/rover` (QR `cucuteni-vase`).

---

## 2. Modelul stării și reguli stricte

Obiectul de stare al comenzii curente:

```json
{
  "commandId": 1,
  "destination": "cucuteni-vase",
  "status": "requested",
  "error": null,
  "updatedAt": 1765111000000
}
```

### Semnificația stărilor `status`
- `idle` — nu există o destinație activă (`destination: null`).
- `requested` — tableta a trimis destinația (`"Du-mă la vas"`). **Motoarele NU au pornit încă.**
- `in_transit` — apare **doar** după ce hardware-ul (sau simulatorul) confirmă că deplasarea a început.
- `arrived` — telefonul (`/rover`) a scanat markerul QR corespunzător destinației active (`cucuteni-vase`) pentru comanda curentă.
- `error` — hardware-ul a raportat o eroare în timpul deplasării (ex. obstacol, timeout, pierdere conexiune).

### Reguli de protecție
1. `commandId` crește monotonic la fiecare comandă nouă (`1, 2, 3...`).
2. Orice `POST /api/rover/state` sau `POST /api/glas` (`action: "arrived"`) cu un `commandId` diferit de cel activ este respins cu **`409 Conflict`**.
3. Markerul QR de pe `/rover` confirmă sosirea **numai** dacă textul QR este identic cu `session.destination` (`"cucuteni-vase"`) și starea este `requested` sau `in_transit`.

---

## 3. Exemple de cereri pentru fiecare pas

> Notă: în dev cu HTTPS local (`@vitejs/plugin-basic-ssl`), folosește `-k` în `curl` pentru certificatul self-signed.

### Pasul 1 — Tableta trimite destinația (`idle` → `requested`)
```bash
curl -k -X POST https://localhost:5173/api/glas \
  -H "Content-Type: application/json" \
  -d '{"action":"visit","target":"cucuteni-vase"}'
```
Răspuns `200 OK`:
```json
{
  "commandId": 1,
  "destination": "cucuteni-vase",
  "status": "requested",
  "error": null,
  "hardwareMode": "external",
  "isSimulation": false,
  "updatedAt": 1765111000000
}
```

### Pasul 2 — Mașinuța citește comanda curentă
```bash
curl -k https://localhost:5173/api/rover/command
```
Răspuns `200 OK`:
```json
{
  "commandId": 1,
  "destination": "cucuteni-vase",
  "status": "requested",
  "error": null,
  "updatedAt": 1765111000000
}
```

### Pasul 3 — Mașinuța confirmă pornirea (`requested` → `in_transit`)
```bash
curl -k -X POST https://localhost:5173/api/rover/state \
  -H "Content-Type: application/json" \
  -d '{"commandId":1,"status":"in_transit"}'
```
Răspuns `200 OK`:
```json
{
  "commandId": 1,
  "destination": "cucuteni-vase",
  "status": "in_transit",
  "error": null,
  "updatedAt": 1765111001200
}
```

### Pasul 4 — Telefonul (`/rover`) scanează QR-ul `cucuteni-vase` (`in_transit` → `arrived`)
```bash
curl -k -X POST https://localhost:5173/api/glas \
  -H "Content-Type: application/json" \
  -d '{"action":"arrived","target":"cucuteni-vase","commandId":1}'
```
*(Opțional, și hardware-ul poate raporta `arrived` pe `/api/rover/state` dacă folosește senzor propriu, cu același `{ "commandId": 1, "status": "arrived" }`.)*

### Pasul 4b — Dacă apare o defecțiune (`requested` / `in_transit` → `error`)
```bash
curl -k -X POST https://localhost:5173/api/rover/state \
  -H "Content-Type: application/json" \
  -d '{"commandId":1,"status":"error","error":"Obstacol detectat pe traseu"}'
```

### Cerere cu `commandId` vechi (respinsă)
```bash
curl -k -X POST https://localhost:5173/api/rover/state \
  -H "Content-Type: application/json" \
  -d '{"commandId":0,"status":"in_transit"}'
```
Răspuns `409 Conflict`:
```json
{
  "error": "Comanda a expirat sau nu corespunde comenzii active."
}
```

### Resetarea sesiunii între vizitatori (`→ idle`)
```bash
curl -k -X POST https://localhost:5173/api/glas \
  -H "Content-Type: application/json" \
  -d '{"action":"reset"}'
```

---

## 4. Testare pe două dispozitive reale (tabletă + telefon)

1. Conectează laptopul, tableta și telefonul la același Wi-Fi.
2. Pornește serverul din `D:\E09\E09`:
   ```powershell
   npm run dev
   ```
   Vite va afișa adresele `https://localhost:5173/` și `https://<IP-laptop>:5173/`.
3. Pe **tabletă**, deschide `https://<IP-laptop>:5173/` și acceptă avertismentul de certificat local (HTTPS self-signed necesar pentru microfon și cameră pe LAN).
4. Pe **telefon**, deschide `https://<IP-laptop>:5173/rover`, acceptă certificatul și pornește camera.
