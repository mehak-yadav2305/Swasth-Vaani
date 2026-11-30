# Swasth Vaani

Swasth Vaani is a lightweight, mobile-friendly, voice-first healthcare communication prototype designed to help rural users and first-time smartphone users upload a medical report, ask questions using their voice in Hindi, English, or regional Indian languages, and listen to simple, clear explanations.

> **Important Medical Notice:** Swasth Vaani is an educational healthcare communication assistant, **not** a doctor or diagnostic tool. It never diagnoses conditions, prescribes medicines, or replaces a qualified healthcare professional.

---

## Core Workflow

1. **Welcome & Language Selection:** Choose **हिन्दी (Hindi)**, **English**, or regional Indian languages (Marathi, Bengali, Tamil, Telugu, Gujarati, Kannada, Punjabi).
2. **Upload Report or Try Demo:** Upload a PDF or image (`PNG`, `JPG`, `WEBP`, `TXT`) of a medical report, or click **Load Sample Report (Demo)** / download the fictional sample PDF to test immediately.
3. **Report Extraction:** Extracts available values—highlighting **Haemoglobin (Hb)** and other common lab values—without ever inventing missing data. Clearly informs the user if a document is unreadable.
4. **Two-Way Voice Conversation:** Press the large microphone button and ask naturally in Hindi or English, such as:
   - *"Meri report mein haemoglobin kitna hai?"*
   - *"Iska simple meaning kya hai?"*
   - *"Mujhe ye report samjha dijiye."*
5. **Spoken & Text Response + Follow-Ups:** Answers in simple everyday language, displays the chat history, speaks the response aloud, and preserves the uploaded report context across follow-up questions.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Live Voice Conversation (Real-Time):** Gemini Live API (`gemini-3.8-live`) over WebSocket (`/api/live`) with 16kHz PCM mic streaming, gapless 24kHz PCM audio playback, and live transcription
- **Turn-Based Voice Fallback:** Browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) with `MediaRecorder` transcription fallback and browser `speechSynthesis` + text input fallback
- **Backend:** Node.js 22 + Express (`server.ts`), `ws` WebSocket bridge, in-memory `multer` upload handling (zero disk persistence of user reports), `unpdf` + `tesseract.js` local extraction fallback, and `@google/genai` (`gemini-4-hydrogen`) when `GEMINI_API_KEY` is provided

---

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | Required? | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | Enables Gemini multimodal PDF/image vision, natural multilingual Q&A, server audio transcription, and server TTS. If omitted, the app launches and runs in **Local Fallback Mode**. |
| `PORT` | Optional | Server port (defaults to `3000`). |
| `APP_URL` | Optional | Public URL where the app is hosted. |

> Never commit `.env` or real API keys to version control.

---

## Running with Docker Compose

Ensure Docker and Docker Compose are installed, then run:

```bash
docker compose up --build
```

Once started, open [http://localhost:3000](http://localhost:3000).

To run with an optional Gemini API key:

```bash
GEMINI_API_KEY="your-key-here" docker compose up --build
```

---

## Local Development & Verification Commands

### 1. Install Dependencies
```bash
npm install
```

### 2. Run in Development Mode
```bash
npm run dev
```

### 3. Type-Check, Build, and Run Production Server
```bash
npm run lint
npm run build
npm start
```

### 4. End-to-End API Smoke Test (with server running on port 3000)
```bash
# Check server health
curl -s http://localhost:3000/api/health

# Download the fictional sample PDF and upload it to /api/report/analyze
curl -s http://localhost:3000/api/sample-report/pdf -o /tmp/sample_report.pdf
curl -s -F "file=@/tmp/sample_report.pdf" -F "language=hi" http://localhost:3000/api/report/analyze

# Load sample report JSON and ask a voice-style Hindi question + follow-up
curl -s -X POST http://localhost:3000/api/report/sample \
  -H "Content-Type: application/json" -d '{"language":"hi"}' > /tmp/sample.json
```

---

## Supported Features & Honest Limitations

- **Works Without Paid/External Keys:** The app boots cleanly and supports the fictional demo sample report, text-based PDF parsing (`unpdf`), local lab value parsing, emergency red-flag detection, bilingual Hindi/English fallback Q&A, and browser speech APIs even when `GEMINI_API_KEY` is not set.
- **Browser Speech Recognition Support:** Live browser speech recognition (`SpeechRecognition`) works best in Chrome, Edge, and Android Chrome. In unsupported browsers (such as Firefox) or when mic permission is denied, an accessible text-input fallback is immediately available.
- **Handwritten or Blurry Scans:** Local fallback OCR (`tesseract.js`) works on clear printed English text images; complex or handwritten reports work best when `GEMINI_API_KEY` is configured. Unreadable files never produce guessed numbers.
- **Regional Languages:** UI language tags and Web Speech BCP-47 locales (`mr-IN`, `bn-IN`, `ta-IN`, `te-IN`, `gu-IN`, `kn-IN`, `pa-IN`) are supported; full conversational translation into regional scripts requires `GEMINI_API_KEY`.
- **Privacy:** Uploaded reports are kept strictly in server memory during request processing and React session state, never saved to disk or a persistent database.
