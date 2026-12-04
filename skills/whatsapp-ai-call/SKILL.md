---
name: whatsapp-ai-call
description: This skill should be used when the user asks to "call someone on WhatsApp", "have the AI call", "make an AI call to Italy", "call my dad on WhatsApp and tell him…", or otherwise wants the assistant to place a WhatsApp voice call where an AI voice talks on their behalf, then report what was said.
---

# WhatsApp AI call

Place a WhatsApp voice call from WhatsApp Web in the user's Chrome. The "WhatsApp AI Caller" extension swaps the microphone for a Gemini Live AI voice that follows a brief. The assistant prepares the brief, starts the call, watches the live transcript, and reports back. The assistant does not speak on the call itself; the extension's AI voice does.

## Before calling

1. **Confirm who and why.** The user's request must name the contact and the goal. If anything is missing (which contact, the language, what to say, what to avoid), ask once. Calling is acting on the user's behalf, so the request itself is the approval only when it names the person and the purpose. Otherwise confirm before dialing.
2. **Check setup.** If this is the first call, or anything fails below, follow the `whatsapp-setup` skill.
3. **Pick the browser.** Use the Chrome browser-control tools (the user's real Chrome, `mcp__claude-in-chrome__*` tools), because the extension is installed there. The built-in browser pane cannot load the extension. Load the Chrome tools in one ToolSearch call and read the chrome-browser skill first if it is listed.

## Write the brief

Write the brief in the user's voice, addressed to the AI, in plain sentences:

- Who is being called and their relationship to the user (e.g. "my friend Sam", "my dad").
- The goal and the key points to get across, as facts the user actually gave. Do not invent details.
- Language to speak (e.g. "Speak Italian"). Gemini switches languages well.
- Tone (warm, playful, formal) and anything off-limits.
- What to find out and bring back, if anything.
- When to wrap up.

The extension always adds rules on top of the brief: say it's an AI calling for the user, never claim to be human, make no commitments, and hang up politely if the person is busy or asks to stop. Don't remove or contradict these rules in the brief.

Show the user the brief in one short message when it goes beyond what they literally said. Skip that step when the brief is a direct restatement of their request.

## Place the call

1. `tabs_context_mcp`, then find an existing `web.whatsapp.com` tab or open one with `tabs_create_mcp` and `navigate` to `https://web.whatsapp.com`.
2. If a QR code shows, WhatsApp Web isn't linked. Stop and ask the user to scan it (see `whatsapp-setup`).
3. Open the contact's chat. Use the search box at the top of the chat list (type the name or the number with country code, e.g. `+39…`) and click the matching result. For a number that isn't saved as a contact, navigate to `https://web.whatsapp.com/send?phone=<digits without +>` instead.
4. Find the **AI Caller** panel at the bottom-right of the page (`#waai-panel`). If it's missing, the extension isn't installed or the page needs a reload: reload once, then fall back to `whatsapp-setup`.
5. Put the brief into the `#waai-brief` textarea (`form_input` or click and type), then click `#waai-arm` ("Arm AI for next call"). Read `#waai-status`: it should say "Armed". If it reports a missing API key, follow `whatsapp-setup`.
6. Click the chat's **voice call** button (phone icon in the chat header, usually `aria-label` "Voice call"). Take a screenshot if it can't be found. If WhatsApp asks for microphone permission, tell the user to click Allow; the assistant must not approve browser permission prompts.
7. The call may open in a separate window. That's expected.

## During the call

- Poll `#waai-status` and `#waai-transcript` every 10–20 seconds with `get_page_text` or `find`. Don't take screenshots in a tight loop.
- The extension starts the AI talking by itself when WhatsApp's call timer starts ticking (the person picked up). If the person answers but the AI stays silent for more than about 4 seconds, click `#waai-speak` ("AI: speak now") right away; people often answer without a clear "hello" and the AI waits for speech.
- If the status never says "listening to the other person" after they pick up, the extension can't hear them. Tell the user to click the extension's toolbar icon once during the call; that switches to capturing the tab's audio.
- The AI hangs up by itself when done, and at the time limit (5 minutes by default). To stop early, click `#waai-end`. If WhatsApp's call is still open after that, click the red end-call button.
- Status messages like "AI voice disconnected (1008 …)" usually mean a wrong model name or an invalid key; see `whatsapp-setup` troubleshooting.

## After the call

Read the final `#waai-transcript` (the options page also keeps the last 20 calls). Report back briefly:

- Whether they answered and how the call ended.
- What they said: key points, answers to anything the user wanted to know, and any requests for the user.
- Anything that needs the user's follow-up.

Quote the transcript only where the exact words matter. Transcripts are machine-generated and can mishear names and numbers; flag anything important that looks garbled.

## Limits to state honestly

- Calls go out from the user's own WhatsApp account through WhatsApp Web automation. This is unofficial and against WhatsApp's terms; there is a small risk to the account, especially with frequent calls. Keep calls personal and occasional, and never use this for bulk or marketing calls.
- The AI voice runs on the user's Gemini API key. On the free tier, Google may use call audio to improve its products.
- WhatsApp Web updates can break the audio hooks. If calls stop working after an update, say so rather than retrying repeatedly.
