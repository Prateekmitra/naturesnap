# 🌿 NatureSnap — AI Plant & Animal Identifier

> **HackXtreme Submission** | Problem Statement #2 — Vision-Powered Web Applications  
> Platform: Web (Browser) | Stack: React + Vite + RunAnywhere Web SDK

---

## 🎯 What It Does

Point your camera at any plant or animal and get instant identification with care tips and fun facts — powered by a vision AI model running **entirely on your device**. No uploads. No cloud. Works on a plane.

**Flow:**
1. Choose mode — Auto / Plants / Animals
2. Snap a photo or upload an image
3. Local vision AI identifies the species instantly
4. Get: common name, scientific name, description, habitat, toxicity warning, care tips & fun facts

---

## 🔒 Why Local Vision AI Wins Here

| Cloud vision apps | NatureSnap |
|---|---|
| Photos sent to remote servers | Photos never leave your device |
| API cost per photo | Zero — forever |
| Fails without internet | Works fully offline |
| Privacy risk | Privacy by architecture |

This is especially important in nature — you're often in remote areas with no signal. NatureSnap works anywhere.

---

## 🛠️ Tech Stack

- **React + Vite** — frontend
- **RunAnywhere Web SDK** — `@runanywhere/web` + `@runanywhere/web-llamacpp`
- **LFM2-VL 450M** — vision language model running via WebAssembly/WebGPU in the browser
- **VLMWorkerBridge** — off-thread inference so UI stays responsive

---

## 🚀 Getting Started

### Requirements
- Node.js 18+
- Chrome 120+ (required for WebGPU support)

### Run

```bash
git clone https://github.com/YOUR_USERNAME/naturesnap
cd naturesnap
npm install
npm run dev
```

Open `http://localhost:5173` in Chrome.

> First launch downloads the vision model (~500MB) to your browser's local storage. After that, fully offline.

### Build & Deploy

```bash
npm run build
# Deploy /dist — vercel.json and netlify.toml configs included
```

---

## 📁 Project Structure

```
naturesnap/
├── src/
│   ├── App.tsx              # All UI — home, camera, analyzing, result screens
│   ├── ai.ts                # VLM prompt + parser for species identification
│   ├── runanywhere.ts       # SDK init + VLM worker wiring
│   ├── types.ts             # Shared TypeScript types
│   ├── workers/
│   │   └── vlm-worker.ts    # Web Worker for off-thread vision inference
│   ├── main.tsx
│   └── index.css
├── vite.config.ts           # WASM config + COOP/COEP headers
├── vercel.json
├── netlify.toml
└── index.html
```

---

## ✅ Hackathon Requirements Met

- [x] Uses RunAnywhere SDK (`@runanywhere/web-llamacpp`)
- [x] Vision/multimodal AI model (LFM2-VL 450M) runs locally in browser
- [x] Camera processing happens entirely client-side
- [x] No images uploaded to external servers for AI inference
- [x] Works fully offline after initial model download
- [x] React web application

---

## ✨ Features

- 📷 Live camera capture with scanning viewfinder animation
- 🖼️ Photo upload support
- 🌍 Auto / Plant / Animal mode selector
- 📖 Info tab — description + habitat
- 💚 Care tips tab — 3 practical tips
- ✨ Fun facts tab — interesting facts about the species
- ⚠️ Toxicity warning badge
- 🔍 Confidence level indicator (High / Medium / Low)
- 📜 Identification history — revisit past results
- 🔒 On-device status indicator

---

## 🎬 Demo Script

1. Open the app, show model loading (once only)
2. Select "Plants" mode
3. Point camera at a plant → snap → show scanning animation
4. Reveal the identification: name, confidence, description
5. Tab through Care Tips and Fun Facts
6. **Turn off WiFi** → snap again → still works instantly
7. Show history — all identifications saved locally, never uploaded
