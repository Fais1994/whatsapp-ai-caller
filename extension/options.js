const DEFAULTS = {
  apiKey: '', ownerName: '', model: 'gemini-3.1-flash-live-preview', voice: 'Puck', maxMinutes: 5, monitor: true,
};
const $ = (id) => document.getElementById(id);
const presetModels = ['gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-preview-09-2025'];

function currentModel() {
  return $('modelSel').value === 'custom' ? $('modelCustom').value.trim() : $('modelSel').value;
}

async function load() {
  const s = { ...DEFAULTS, ...((await chrome.storage.local.get('waai_settings')).waai_settings || {}) };
  $('apiKey').value = s.apiKey;
  $('ownerName').value = s.ownerName;
  if (presetModels.includes(s.model)) $('modelSel').value = s.model;
  else { $('modelSel').value = 'custom'; $('modelCustom').style.display = ''; $('modelCustom').value = s.model; }
  $('voice').value = s.voice;
  $('maxMinutes').value = s.maxMinutes;
  $('monitor').checked = s.monitor;

  const { waai_calls = [] } = await chrome.storage.local.get('waai_calls');
  if (waai_calls.length) {
    $('calls').innerHTML = '';
    waai_calls.forEach((c) => {
      const d = document.createElement('details');
      const sum = document.createElement('summary');
      sum.textContent = `${new Date(c.at).toLocaleString()}: ${c.reason}`;
      const pre = document.createElement('pre');
      pre.style.whiteSpace = 'pre-wrap';
      pre.textContent = `Brief: ${c.brief || '(none)'}\n\n` +
        c.transcript.map((t) => `${t.who === 'ai' ? 'AI' : 'Them'}: ${t.text}`).join('\n');
      d.append(sum, pre);
      $('calls').append(d);
    });
  }
}

$('modelSel').addEventListener('change', () => {
  $('modelCustom').style.display = $('modelSel').value === 'custom' ? '' : 'none';
});

$('save').addEventListener('click', async () => {
  const s = {
    apiKey: $('apiKey').value.trim(),
    ownerName: $('ownerName').value.trim(),
    model: currentModel() || DEFAULTS.model,
    voice: $('voice').value,
    maxMinutes: Math.min(60, Math.max(1, Number($('maxMinutes').value) || 5)),
    monitor: $('monitor').checked,
  };
  await chrome.storage.local.set({ waai_settings: s });
  $('msg').textContent = 'Saved.';
});

$('test').addEventListener('click', () => {
  const key = $('apiKey').value.trim();
  if (!key) { $('msg').textContent = 'Enter an API key first.'; return; }
  $('msg').textContent = 'Connecting…';
  const ws = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(key));
  ws.binaryType = 'arraybuffer';
  let ok = false;
  const timeout = setTimeout(() => { if (!ok) { $('msg').textContent = 'No answer from Gemini after 10 s.'; ws.close(); } }, 10000);
  ws.onopen = () => ws.send(JSON.stringify({
    setup: { model: `models/${currentModel()}`, generationConfig: { responseModalities: ['AUDIO'] } },
  }));
  ws.onmessage = (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data));
    if (msg.setupComplete) {
      ok = true;
      clearTimeout(timeout);
      $('msg').textContent = `Works: ${currentModel()} accepted the key. Remember to press Save.`;
      ws.close();
    }
  };
  ws.onclose = (ev) => {
    if (!ok) { clearTimeout(timeout); $('msg').textContent = `Failed (${ev.code}): ${ev.reason || 'check the key and model name'}`; }
  };
});

load();
