import Clinic from '../models/Clinic.js';
import redis from '../config/redis.js';
import { handleMessage } from '../services/conversation.js';
import { HttpError } from '../utils/httpError.js';
import logger from '../utils/logger.js';
import { isValidHmac } from '../utils/signature.js';

const SEEN_TTL_SEC = 24 * 60 * 60;

/** Meta calls this once, when the webhook is set up. */
export function verifyWebhook(req, res) {
  const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && mode === 'subscribe' && token === expected) {
    return res.status(200).type('text').send(String(challenge));
  }
  return res.sendStatus(403);
}

/**
 * Incoming WhatsApp messages. All work happens before the response, because a Vercel function
 * may be frozen once it has replied.
 */
export async function handleIncoming(req, res) {
  const signature = req.get('x-hub-signature-256')?.replace(/^sha256=/, '');
  if (!isValidHmac(req.body, signature, process.env.WHATSAPP_APP_SECRET)) {
    throw new HttpError(403, 'Invalid signature', 'INVALID_SIGNATURE');
  }

  const changes = (JSON.parse(req.body.toString()).entry ?? []).flatMap((entry) => entry.changes ?? []);
  for (const { value } of changes) {
    for (const message of value?.messages ?? []) {
      // Meta sends a message again when it doesn't get a quick answer. Claiming the id first
      // stops a repeat from booking twice. If our work fails, the claim is released for the retry.
      const seen = `wa-message:${message.id}`;
      if (!(await redis.claim(seen, SEEN_TTL_SEC))) continue;
      try {
        await receive(message, value.metadata?.display_phone_number);
      } catch (err) {
        await redis.del(seen);
        throw err;
      }
    }
  }
  return res.sendStatus(200);
}

async function receive(message, displayPhoneNumber) {
  const whatsappNumber = String(displayPhoneNumber ?? '').replace(/\D/g, '');
  const clinic = whatsappNumber && (await Clinic.findOne({ whatsappNumber }).lean());
  if (!clinic) {
    logger.warn('WhatsApp message for a number that is not registered to any clinic');
    return;
  }
  // Photos, voice notes and so on have no text. An empty text gets the help reply.
  await handleMessage({ clinic, from: message.from, text: message.text?.body ?? '' });
}
