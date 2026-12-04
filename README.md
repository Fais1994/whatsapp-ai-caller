# WhatsApp AI Caller

Free WhatsApp AI calls and messaging, run from your own WhatsApp account in Chrome.

- **AI calls:** The assistant opens WhatsApp Web, writes a brief for the AI, and starts a voice call. The Chrome extension swaps your microphone for a Gemini Live AI voice that talks to the other person and keeps a transcript. The assistant then summarizes the call.
- **Messages:** The assistant reads, summarizes, searches and sends WhatsApp messages through WhatsApp Web.
- **Setup helper:** guides you through installing the extension, getting a free Gemini key, and linking WhatsApp Web.

## Cost

Free with a Gemini API free-tier key and WhatsApp Web's built-in calling. Calls to any country cost nothing extra, because they're WhatsApp calls, not phone calls.

## Requirements

- Chrome with the Chrome browser-control tools connected
- WhatsApp Web linked to your phone, with web calling available on your account
- The `extension/` folder loaded via chrome://extensions → Developer mode → Load unpacked
- A Gemini API key from https://aistudio.google.com/apikey

## How the extension works

- `page-hook.js` runs inside WhatsApp Web. While the AI is armed, it gives WhatsApp an AI-generated audio track instead of your mic. It also taps the other person's audio (WebRTC track, media element, or a tab-capture fallback) and plays the AI's replies into the call.
- `bridge.js` relays audio to the background worker and draws the AI Caller panel. The panel holds the brief, the arm/disarm, speak-now and end buttons, the status line and the live transcript.
- `background.js` runs the Gemini Live WebSocket session: 16 kHz PCM in, 24 kHz PCM out, with input and output transcription. It also enforces the time limit and saves the last 20 transcripts.
- `options.html` holds the settings: API key, your name, model, voice, time limit, listen-in, a connection test, and call history.

The AI always says it is an AI calling on your behalf, never claims to be human, and makes no commitments.

## Caveats

- This automates a personal WhatsApp account, which is unofficial and against WhatsApp's terms. There is a small risk to the account. Use it for occasional personal calls only.
- On Gemini's free tier, Google may use the audio sent to it to improve its products.
- WhatsApp Web changes can break the audio hooks. Console logs are tagged `[WA-AI]`.

## License and credit

Licensed under the [Apache License 2.0](LICENSE). Copyright 2026 Faissal El Idrissi.
If you redistribute this project or build on it, keep the attribution in [NOTICE](NOTICE).
To cite it, use GitHub's "Cite this repository" button (from [CITATION.cff](CITATION.cff)).
