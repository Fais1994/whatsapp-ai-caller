---
name: whatsapp-setup
description: This skill should be used when the user asks to "set up WhatsApp AI calls", "install the WhatsApp AI Caller extension", "get a Gemini API key", "link WhatsApp Web", or when a WhatsApp AI call or message fails because the extension, the API key, or the WhatsApp Web link is missing or broken.
---

# Setting up WhatsApp AI calls and messages

Get three things working once: WhatsApp Web linked in Chrome, the WhatsApp AI Caller extension installed, and a Gemini API key saved in it. Walk the user through each step in plain language, one step at a time, and check each one before moving on. Steps that involve passwords, keys being typed, permission prompts or `chrome://` pages are the user's to do. Guide them; don't do those steps for them.

## 1. Link WhatsApp Web

Open `https://web.whatsapp.com` in the user's Chrome (the Chrome browser-control tools). If a QR code shows, ask the user to scan it: on the phone, WhatsApp → Settings → Linked devices → Link a device. Wait until the chat list appears.

Voice calls in WhatsApp Web need a recent Chrome and an account where web calling has rolled out. Check that an open chat shows a phone (voice call) icon in its header. If it doesn't, tell the user web calling isn't available on their account yet. Messages still work.

## 2. Install the extension

The extension's files ship with this plugin in `${CLAUDE_PLUGIN_ROOT}/extension`, and as a separate `whatsapp-ai-caller-extension.zip`.

1. Get the folder onto the user's computer. If a device connection to their computer exists, write the extension folder into a connected folder (for example their Documents folder, as `WhatsApp AI Caller extension`) and say where it went. Otherwise send the zip and ask them to unzip it somewhere permanent; Chrome loads it from that spot every time.
2. Have the user open `chrome://extensions`, turn on **Developer mode** (top-right), click **Load unpacked**, and choose the extension folder (the one containing `manifest.json`).
3. Optional: pin the extension (puzzle-piece icon → pin) so its toolbar icon is easy to click during calls.
4. Reload any open WhatsApp Web tab. The **AI Caller** panel should appear at the bottom-right.

## 3. Add a Gemini API key (free)

1. Have the user go to `https://aistudio.google.com/apikey`, sign in with a Google account, and create an API key. The free tier is enough for occasional calls.
2. Have them click the extension's toolbar icon (or the panel's settings) to open its settings page. They paste the key themselves and enter their name; the AI uses that name ("an AI assistant calling on behalf of …").
3. Click **Test Gemini connection**. "Works" means the key and model are fine. Then click **Save**.
4. Mention once: on Gemini's free tier, Google may use call audio to improve its products.

## 4. First test

Suggest a short test call to a friend who knows it's coming, with a simple brief like "Say hi, tell them this is a test of Faissal's AI caller, ask how their day is, then say goodbye." Then follow the `whatsapp-ai-call` skill.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| No AI Caller panel | Extension not loaded, or the tab was open before install. Reload the tab; check `chrome://extensions` shows it enabled with no errors. |
| Status: "Missing Gemini API key" | Key not saved. Open settings, paste, test, then **Save**. |
| "AI voice disconnected (1007/1008 …)" | Invalid key or a model name that isn't available. In settings, try the other listed Live model and test again. |
| Call connects but the other person hears silence | WhatsApp asked for the mic before the AI was armed. Arm first, then start the call; hang up and redial if needed. |
| AI never responds; status never says it's listening to the other person | The extension can't tap their audio. During the call, click the extension's toolbar icon once to switch to tab-audio capture. |
| AI talks over itself or hears itself | Turn off "Play the AI's voice on this computer" in settings, or use headphones. |
| Worked before, broke after a WhatsApp update | WhatsApp changed its web calling internals. The audio hooks may need updating; report it rather than retrying in a loop. |

Developer details for fixing the extension: open DevTools on the WhatsApp Web tab and filter the console for `[WA-AI]`. Use "Inspect views: service worker" on `chrome://extensions` for the Gemini side.
