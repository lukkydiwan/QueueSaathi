import { Router } from 'express';
import { processIncomingForTest } from '../controllers/webhookController.js';
import { testOutbox } from '../services/whatsappService.js';
import Clinic from '../models/Clinic.js';

const router = Router();

// Only active in test mode
router.use((req, res, next) => {
  if (process.env.WHATSAPP_TEST_MODE !== 'true') {
    return res.status(404).json({ error: 'Test mode is disabled' });
  }
  next();
});

// Simulate patient sending a WhatsApp message
router.post('/message', async (req, res) => {
  const { from, text, clinicWhatsapp } = req.body;
  if (!from || !text || !clinicWhatsapp) {
    return res.status(400).json({ error: 'from, text, clinicWhatsapp required' });
  }
  const io = req.app.get('io');
  await processIncomingForTest(from, text, clinicWhatsapp, io);
  res.json({ ok: true });
});

// Get all messages sent TO a patient (for test UI polling)
router.get('/outbox', (req, res) => {
  res.json({ messages: testOutbox });
});

// Clear outbox and session (useful when starting a fresh test)
router.post('/outbox/clear', async (req, res) => {
  testOutbox.length = 0;
  res.json({ ok: true });
});

router.post('/session/clear', async (req, res) => {
  const { from } = req.body;
  if (from) {
    const { clearSession } = await import('../services/sessionService.js');
    await clearSession(from);
  }
  res.json({ ok: true });
});

// List registered clinics (handy for picking clinicWhatsapp)
router.get('/clinics', async (req, res) => {
  const clinics = await Clinic.find({}, 'name whatsappNumber doctors').lean();
  res.json({ clinics });
});

// Serve the test chat UI
router.get('/chat', (req, res) => {
  res.send(chatHTML());
});

function chatHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>QueueSaathi — WhatsApp Test</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; background: #e5ddd5; height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .phone { background: #fff; width: 390px; height: 700px; border-radius: 24px; box-shadow: 0 8px 32px #0003; display: flex; flex-direction: column; overflow: hidden; }
    .header { background: #075e54; color: #fff; padding: 14px 16px; display: flex; align-items: center; gap: 12px; }
    .avatar { width: 38px; height: 38px; background: #25d366; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 18px; }
    .header-text h2 { font-size: 15px; }
    .header-text p { font-size: 12px; opacity: .75; }
    select { margin: 8px 12px; padding: 6px 10px; border-radius: 8px; border: 1px solid #ccc; font-size: 13px; }
    .messages { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .bubble { max-width: 80%; padding: 8px 12px; border-radius: 12px; font-size: 13px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
    .bubble.sent { background: #dcf8c6; align-self: flex-end; border-bottom-right-radius: 2px; }
    .bubble.recv { background: #fff; align-self: flex-start; border-bottom-left-radius: 2px; box-shadow: 0 1px 2px #0001; }
    .bubble .time { font-size: 10px; color: #999; margin-top: 4px; text-align: right; }
    .input-row { display: flex; gap: 8px; padding: 10px 12px; background: #f0f0f0; border-top: 1px solid #ddd; }
    .input-row input { flex: 1; border: none; border-radius: 20px; padding: 10px 14px; font-size: 14px; outline: none; }
    .input-row button { background: #075e54; color: #fff; border: none; border-radius: 50%; width: 40px; height: 40px; cursor: pointer; font-size: 18px; display: flex; align-items: center; justify-content: center; }
    .from-row { display: flex; gap: 8px; align-items: center; padding: 0 12px 4px; }
    .from-row label { font-size: 12px; color: #666; }
    .from-row input { flex: 1; border: 1px solid #ccc; border-radius: 8px; padding: 5px 10px; font-size: 13px; }
    .quick-btns { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 12px 8px; }
    .quick-btns button { background: #ffffffcc; border: 1px solid #ccc; border-radius: 14px; padding: 4px 12px; font-size: 12px; cursor: pointer; }
    .quick-btns button:hover { background: #e2ffc9; }
  </style>
</head>
<body>
<div class="phone">
  <div class="header">
    <div class="avatar">🏥</div>
    <div class="header-text">
      <h2 id="clinicName">Loading clinic...</h2>
      <p>WhatsApp Test Mode</p>
    </div>
  </div>

  <select id="clinicSelect" onchange="selectClinic()">
    <option value="">-- Select Clinic --</option>
  </select>

  <div class="from-row">
    <label>Your number:</label>
    <input id="fromInput" value="919876543210" placeholder="91XXXXXXXXXX" />
  </div>

  <div class="quick-btns">
    <button onclick="send('Hi')">Hi</button>
    <button onclick="send('BOOK')">BOOK</button>
    <button onclick="send('1')">1</button>
    <button onclick="send('2')">2</button>
    <button onclick="send('YES')">YES</button>
    <button onclick="send('NO')">NO</button>
    <button onclick="send('STATUS')">STATUS</button>
    <button onclick="send('CANCEL')">CANCEL</button>
    <button onclick="resetSession()" style="background:#fee2e2;border-color:#fca5a5;color:#b91c1c">↺ Reset</button>
  </div>

  <div class="messages" id="messages"></div>

  <div class="input-row">
    <input id="msgInput" placeholder="Type a message..." onkeydown="if(event.key==='Enter') send()" />
    <button onclick="send()">➤</button>
  </div>
</div>

<script>
  let clinicWhatsapp = '';
  let pollTimer;

  async function loadClinics() {
    const r = await fetch('/test/clinics');
    const { clinics } = await r.json();
    const sel = document.getElementById('clinicSelect');
    clinics.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.whatsappNumber;
      opt.textContent = c.name + ' (' + c.whatsappNumber + ')';
      sel.appendChild(opt);
    });
    if (clinics.length >= 1) {
      sel.value = clinics[0].whatsappNumber;
      await selectClinic();
    }
  }

  async function selectClinic() {
    const sel = document.getElementById('clinicSelect');
    clinicWhatsapp = sel.value;
    const text = sel.options[sel.selectedIndex]?.text ?? '';
    document.getElementById('clinicName').textContent = text.split(' (')[0] || 'Clinic';
    document.getElementById('messages').innerHTML = '';
    // Clear server outbox and reset counter so old messages don't bleed in
    await fetch('/test/outbox/clear', { method: 'POST' });
    lastSeen = 0;
    startPolling();
    addBubble('Connected to ' + (text.split(' (')[0] || 'clinic') + '. Tap BOOK to start.', 'recv');
  }

  async function send(text) {
    const msg = text ?? document.getElementById('msgInput').value.trim();
    if (!msg) return;
    if (!clinicWhatsapp) {
      addBubble('⚠️ Please select a clinic first from the dropdown above.', 'recv');
      return;
    }
    const from = document.getElementById('fromInput').value.trim();

    addBubble(msg, 'sent');
    document.getElementById('msgInput').value = '';

    await fetch('/test/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, text: msg, clinicWhatsapp }),
    });

    // Poll immediately for reply
    setTimeout(pollOutbox, 400);
  }

  let lastSeen = 0;
  async function pollOutbox() {
    const r = await fetch('/test/outbox');
    const { messages } = await r.json();
    const from = document.getElementById('fromInput').value.trim();
    const newMsgs = messages.filter((m, i) => i >= lastSeen && m.to === from);
    newMsgs.forEach(m => addBubble(m.text, 'recv', m.at));
    lastSeen = messages.length;
  }

  function startPolling() {
    clearInterval(pollTimer);
    lastSeen = 0;
    pollTimer = setInterval(pollOutbox, 2000);
  }

  function addBubble(text, type, time) {
    const box = document.getElementById('messages');
    const div = document.createElement('div');
    div.className = 'bubble ' + type;
    const t = time ? new Date(time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const safe = text.split('\\n').join('<br>').split('*').join('★');
    div.innerHTML = safe + '<div class="time">' + t + '</div>';
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  async function resetSession() {
    const from = document.getElementById('fromInput').value.trim();
    await fetch('/test/outbox/clear', { method: 'POST' });
    await fetch('/test/session/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from }) });
    lastSeen = 0;
    document.getElementById('messages').innerHTML = '';
    addBubble('Session reset. Tap BOOK to start fresh.', 'recv');
  }

  loadClinics();
</script>
</body>
</html>`;
}

export default router;
