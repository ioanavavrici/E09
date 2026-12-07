# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Gesturi și fișa muzeală GLAS

După `npm install`, pornește aplicația cu `npm run dev`, alege **Gesturi** și permite accesul la cameră. Fișierele WASM sunt copiate la instalare, iar modelul de mână este în `public/mediapipe/hand_landmarker.task`. După 2,5 secunde fără mâini în cadru, chatul afișează posturile detectate de MediaPipe și camera este gata pentru următoarea secvență. Recunoașterea pentru demo combină local mișcarea mâinilor cu poziția lor față de gură, normalizată după distanța dintre ochi. Ține fața și mâinile în cadru când semnezi.

Modul încarcă automat semnele de referință, inclusiv vocabularul despre cultură și muzeu. Fă un semn din lista afișată, apoi coboară mâinile. Poți adăuga opțional cuvinte sau exemple suplimentare din **Vocabular și exemple suplimentare**.

Datele inițiale sunt puncte normalizate ale mâinilor, extrase cu MediaPipe din câte o demonstrație a [dicționarului video PeSemne](https://pesemne.ro/dictionar/) și din clipuri ale [dicționarului DLMG](https://dlmg.ro/dictionar/). În proiect se găsesc doar coordonatele, fără clipurile originale. Recunoașterea este experimentală și acoperă semne individuale.

Pentru răspunsuri generate local în chat, pornește Ollama și rulează `ollama pull gemma3:4b`. Când Ollama este indisponibil, chatul caută răspunsul în fișa `src/cucuteni-knowledge.js`, bazată pe materialul educațional al misiunii. Completează fișa exponatului cu detalii de inventar când sunt disponibile de la muzeu.
