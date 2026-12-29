import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { processIncomingForTest } from '../controllers/webhookController.js';
import { clearOutbox, readOutbox } from '../services/whatsappService.js';
import { asyncHandler } from '../middleware/errors.js';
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
router.post('/message', asyncHandler(async (req, res) => {
  const { from, text, clinicWhatsapp } = req.body;
  if (!from || !text || !clinicWhatsapp) {
    return res.status(400).json({ error: 'from, text, clinicWhatsapp required' });
  }
  const io = req.app.get('io');
  await processIncomingForTest(from, text, clinicWhatsapp, io);
  res.json({ ok: true });
}));

// Get all messages sent TO a patient (for test UI polling)
router.get('/outbox', asyncHandler(async (req, res) => {
  res.json({ messages: await readOutbox() });
}));

// Clear outbox and session (useful when starting a fresh test)
router.post('/outbox/clear', asyncHandler(async (req, res) => {
  await clearOutbox();
  res.json({ ok: true });
}));

router.post('/session/clear', asyncHandler(async (req, res) => {
  const { from } = req.body;
  if (from) {
    const { clearSession } = await import('../services/sessionService.js');
    await clearSession(from);
  }
  res.json({ ok: true });
}));

// List registered clinics (handy for picking clinicWhatsapp)
router.get('/clinics', asyncHandler(async (req, res) => {
  const clinics = await Clinic.find({}, 'name whatsappNumber doctors').lean();
  res.json({ clinics });
}));

// Serve the test chat UI
router.get('/chat', (req, res) => {
  res.send(chatHTML());
});

router.get('/chat.js', (req, res) => {
  res.sendFile(fileURLToPath(new URL('./test-chat-client.js', import.meta.url)));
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

  <select id="clinicSelect">
    <option value="">-- Select Clinic --</option>
  </select>

  <div class="from-row">
    <label>Your number:</label>
    <input id="fromInput" value="919876543210" placeholder="91XXXXXXXXXX" />
  </div>

  <div class="quick-btns">
    <button data-message="Hi">Hi</button>
    <button data-message="BOOK">BOOK</button>
    <button data-message="1">1</button>
    <button data-message="2">2</button>
    <button data-message="YES">YES</button>
    <button data-message="NO">NO</button>
    <button data-message="STATUS">STATUS</button>
    <button data-message="CANCEL">CANCEL</button>
    <button id="reset" style="background:#fee2e2;border-color:#fca5a5;color:#b91c1c">↺ Reset</button>
  </div>

  <div class="messages" id="messages"></div>

  <div class="input-row">
    <input id="msgInput" placeholder="Type a message..." />
    <button id="send">➤</button>
  </div>
</div>

<script src="/test/chat.js"></script>
</body>
</html>`;
}

export default router;
