// Background worker: keeps call state, runs the Gemini Live voice session, and
// routes audio between WhatsApp Web (via bridge.js) and Gemini.
const DEFAULTS = {
  apiKey: '',
  ownerName: '',
  model: 'gemini-3.1-flash-live-preview',
  voice: 'Puck',
  maxMinutes: 5,
  monitor: true,
};
const WS_URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=';

const ports = new Set(); // { port, tabId, top }
let st = { armed: false, brief: '', status: 'Idle', transcript: [], monitor: true };
let ws = null;
let wsReady = false;
let pending = [];
let audioPort = null;
let timers = [];
let timersStarted = false;
let stateTimer = null;
let resumeHandle = null;   // Gemini session-resumption handle (reconnect without losing context)
let reconnecting = false;

const getSettings = async () => ({ ...DEFAULTS, ...((await chrome.storage.local.get('waai_settings')).waai_settings || {}) });

chrome.storage.local.get('waai_state').then(({ waai_state }) => {
  if (waai_state) st = { ...st, ...waai_state };
});

function persist() {
  chrome.storage.local.set({ waai_state: { armed: st.armed, brief: st.brief, status: st.status, transcript: st.transcript, monitor: st.monitor } });
}

function broadcast(msg, filter = () => true) {
  for (const p of ports) if (filter(p)) { try { p.port.postMessage(msg); } catch (e) { /* closed */ } }
}

function pushState(now = false) {
  const go = () => { stateTimer = null; broadcast({ type: 'state', state: st }); persist(); };
  if (now) { clearTimeout(stateTimer); go(); } else if (!stateTimer) stateTimer = setTimeout(go, 300);
}

function setStatus(s) { st.status = s; pushState(true); }

// ---------------- ports from WhatsApp Web ----------------
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'waai') return;
  const entry = { port, tabId: port.sender && port.sender.tab ? port.sender.tab.id : null, top: false };
  ports.add(entry);
  port.onDisconnect.addListener(() => { ports.delete(entry); if (audioPort === entry) audioPort = null; });
  port.onMessage.addListener((m) => onPageMessage(entry, m));
});

async function onPageMessage(entry, m) {
  switch (m.type) {
    case 'hello':
      entry.top = !!m.top;
      entry.port.postMessage({ type: 'state', state: st });
      break;

    case 'arm': {
      const s = await getSettings();
      if (!s.apiKey) {
        setStatus('Missing Gemini API key: click the extension icon and add your free key first.');
        return;
      }
      closeGemini();
      st = { ...st, armed: true, brief: m.brief || '', transcript: [], monitor: s.monitor, inLevel: 0, aiChunks: 0, kicked: false,
        status: 'Armed. Start a WhatsApp voice call now; the AI will speak for you.' };
      pushState(true);
      break;
    }

    case 'disarm':
      endSession('Disarmed');
      break;

    case 'call-started':
      if (st.armed) { setStatus('Call starting… AI is waiting for them to pick up.'); openGemini(); }
      break;

    case 'remote-audio-found':
      if (st.armed) { if (!audioPort) audioPort = entry; setStatus(`Connected: listening to the other person (${m.origin}).`); openGemini(); }
      break;

    case 'mic-audio':
      if (!st.armed) return;
      if (!audioPort) audioPort = entry;
      if (audioPort !== entry) return; // only one source of remote audio
      if (!ws) openGemini();
      sendAudio(m.b64);
      if (typeof m.level === 'number') {
        st.inLevel = Math.max((st.inLevel || 0) * 0.9, m.level);
        pushState();
      }
      break;

    case 'call-ended':
      if (st.armed) endSession(`Call ended (${m.reason}).`);
      break;

    case 'call-answered':
      if (st.armed && !st.kicked) {
        st.kicked = true;
        if (!st.aiChunks) sendText('(They just picked up. Greet them and give your opening line now.)');
        setStatus('They picked up; the AI is starting the conversation.');
      }
      break;

    case 'speak-now':
      sendText('(The other person is on the line now. Greet them and give your opening line.)');
      break;

    case 'end-ai':
      broadcast({ type: 'end-call' });
      endSession('Ended from the panel.');
      break;

    case 'error':
      setStatus(m.message);
      break;
  }
}

// ---------------- Gemini Live ----------------
function systemPrompt(s, brief) {
  const owner = s.ownerName || 'the person who set up this call';
  return `You are a voice assistant speaking on a live WhatsApp voice call on behalf of ${owner}.

Always follow these rules:
- Early in the call, say plainly that you are an AI assistant calling on behalf of ${owner}. Never claim or imply that you are human; if asked, confirm you are an AI.
- Talk like a person on the phone: short turns of one or two sentences, then let them speak. Don't read out lists.
- Only state facts that are in the brief. If you don't know something, say you'll pass the question on to ${owner}.
- Don't agree to payments or commitments and don't share personal details beyond the brief; offer to have ${owner} follow up instead.
- If they are busy, upset, or ask you to stop, apologise briefly, say goodbye and end the call.
- The call begins when they pick up; they usually say "hello" first. Then greet them and give your opening.
- When the conversation is finished, say goodbye and then call the end_call tool.

Brief from ${owner}:
${brief || `(No brief given.) Say hello, explain that you are an AI assistant calling on behalf of ${owner}, and ask whether they would like to leave a message for him.`}`;
}

let opening = false;
async function openGemini() {
  if (ws || opening) return;
  opening = true;
  const s = await getSettings();
  opening = false;
  if (ws) return;
  if (!s.apiKey) { setStatus('Missing Gemini API key.'); return; }
  wsReady = false;
  ws = new WebSocket(WS_URL + encodeURIComponent(s.apiKey));
  ws.binaryType = 'arraybuffer';
  const sock = ws;

  sock.onopen = () => {
    sock.send(JSON.stringify({
      setup: {
        model: `models/${s.model}`,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.voice } } },
        },
        systemInstruction: { parts: [{ text: systemPrompt(s, st.brief) }] },
        tools: [{ functionDeclarations: [{ name: 'end_call', description: 'Hang up the WhatsApp call. Use only after saying goodbye.' }] }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        // Long calls: Gemini drops a connection after ~10 min and audio sessions after ~15 min.
        // Compression keeps the session going; resumption lets us reconnect mid-call.
        contextWindowCompression: { slidingWindow: {} },
        sessionResumption: resumeHandle ? { handle: resumeHandle } : {},
      },
    }));
  };

  sock.onmessage = (ev) => {
    let msg;
    try {
      msg = JSON.parse(typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data));
    } catch (e) { return; }
    handleGemini(msg, s);
  };

  sock.onclose = (ev) => {
    if (ws === sock) {
      ws = null;
      wsReady = false;
      if (st.armed && resumeHandle && !reconnecting) { reconnectGemini('connection closed'); return; }
      if (st.armed) setStatus(`AI voice disconnected (${ev.code}${ev.reason ? ': ' + ev.reason : ''}).`);
    }
  };
  sock.onerror = () => { /* onclose reports the reason */ };
}

function handleGemini(msg, s) {
  if (msg.setupComplete) {
    wsReady = true;
    pending.forEach((p) => ws.send(p));
    pending = [];
    if (reconnecting) { reconnecting = false; setStatus('AI reconnected; the conversation continues.'); }
    else setStatus('AI connected and listening.');
    if (!timersStarted) startTimers(s.maxMinutes);
  }
  if (msg.sessionResumptionUpdate && msg.sessionResumptionUpdate.resumable && msg.sessionResumptionUpdate.newHandle) {
    resumeHandle = msg.sessionResumptionUpdate.newHandle;
  }
  const sc = msg.serverContent;
  if (sc) {
    if (sc.interrupted) broadcast({ type: 'ai-interrupt' });
    const parts = (sc.modelTurn && sc.modelTurn.parts) || [];
    for (const p of parts) {
      if (p.inlineData && p.inlineData.data && /audio/.test(p.inlineData.mimeType || 'audio')) {
        broadcast({ type: 'ai-audio', b64: p.inlineData.data });
        st.aiChunks = (st.aiChunks || 0) + 1;
      }
    }
    if (sc.inputTranscription && sc.inputTranscription.text) addTx('them', sc.inputTranscription.text);
    if (sc.outputTranscription && sc.outputTranscription.text) addTx('ai', sc.outputTranscription.text);
  }
  if (msg.toolCall && msg.toolCall.functionCalls) {
    const responses = msg.toolCall.functionCalls.map((fc) => ({ id: fc.id, name: fc.name, response: { result: 'ok' } }));
    safeSend({ toolResponse: { functionResponses: responses } });
    if (msg.toolCall.functionCalls.some((fc) => fc.name === 'end_call')) {
      setTimeout(() => { broadcast({ type: 'end-call' }); endSession('The AI said goodbye and hung up.'); }, 2500);
    }
  }
  if (msg.goAway) {
    if (st.armed && resumeHandle) reconnectGemini('connection refresh');
    else setStatus(`Gemini session ending soon (${msg.goAway.timeLeft || 'shortly'}).`);
  }
}

// Swap to a fresh connection that resumes the same conversation.
function reconnectGemini(why) {
  if (!st.armed || reconnecting) return;
  reconnecting = true;
  const old = ws;
  ws = null;
  wsReady = false;
  pending = [];
  if (old) { try { old.close(1000, 'resuming'); } catch (e) { /* ignore */ } }
  setStatus(`Keeping the call going (${why})…`);
  openGemini();
}

function addTx(who, text) {
  const last = st.transcript[st.transcript.length - 1];
  if (last && last.who === who) last.text += text;
  else st.transcript.push({ who, text: text.trimStart(), at: Date.now() });
  pushState();
}

function safeSend(obj) {
  const data = JSON.stringify(obj);
  if (ws && wsReady) ws.send(data);
  else { pending.push(data); if (pending.length > 60) pending.shift(); }
}
const sendAudio = (b64) => safeSend({ realtimeInput: { audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } } });
const sendText = (text) => safeSend({ realtimeInput: { text } });

function startTimers(maxMinutes) {
  timersStarted = true;
  timers.forEach(clearTimeout);
  const ms = Math.max(1, Number(maxMinutes) || 5) * 60000;
  timers = [
    setTimeout(() => sendText('(Time is nearly up. Wrap up politely, say goodbye, then call end_call.)'), Math.max(0, ms - 30000)),
    setTimeout(() => { broadcast({ type: 'end-call' }); endSession('Time limit reached.'); }, ms),
  ];
}

function closeGemini() {
  timers.forEach(clearTimeout);
  timers = [];
  timersStarted = false;
  resumeHandle = null;
  reconnecting = false;
  if (ws) { try { ws.close(1000, 'call finished'); } catch (e) { /* ignore */ } }
  ws = null;
  wsReady = false;
  pending = [];
  audioPort = null;
}

async function endSession(reason) {
  const hadCall = st.transcript.length > 0;
  closeGemini();
  st.armed = false;
  st.status = reason;
  if (hadCall) {
    const { waai_calls = [] } = await chrome.storage.local.get('waai_calls');
    waai_calls.unshift({ at: Date.now(), brief: st.brief, transcript: st.transcript, reason });
    await chrome.storage.local.set({ waai_calls: waai_calls.slice(0, 20) });
  }
  pushState(true);
}

// ---------------- toolbar icon ----------------
// During an armed call on WhatsApp Web: switch to capturing the tab's audio (fallback
// if the other person's voice isn't being picked up). Otherwise: open settings.
chrome.action.onClicked.addListener(async (tab) => {
  if (st.armed && tab && tab.url && tab.url.startsWith('https://web.whatsapp.com')) {
    try {
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id, consumerTabId: tab.id });
      broadcast({ type: 'tab-stream', streamId }, (p) => p.tabId === tab.id && p.top);
      setStatus('Using tab audio to hear the other person.');
    } catch (e) {
      setStatus('Tab audio capture failed: ' + e.message);
    }
  } else {
    chrome.runtime.openOptionsPage();
  }
});
