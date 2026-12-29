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
  div.textContent = text;
  const timestamp = document.createElement('div');
  timestamp.className = 'time';
  timestamp.textContent = t;
  div.appendChild(timestamp);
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

document.getElementById('clinicSelect').addEventListener('change', selectClinic);
document.querySelectorAll('[data-message]').forEach(button => {
  button.addEventListener('click', () => send(button.dataset.message));
});
document.getElementById('reset').addEventListener('click', resetSession);
document.getElementById('send').addEventListener('click', () => send());
document.getElementById('msgInput').addEventListener('keydown', event => {
  if (event.key === 'Enter') send();
});

loadClinics();
