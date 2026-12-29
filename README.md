# QueueSaathi

Patients book a clinic token in a WhatsApp chat. Doctors and reception run the queue from one live screen.

**[Try the live demo](https://queuesaathi-aeys.onrender.com)**: press one button, book a token as a patient, and watch it appear on the doctor's side. You need no login and no WhatsApp account.

> The demo runs on a free server that sleeps after 15 minutes without visitors. The first visit after that can take about a minute to load.

![The demo: a patient's chat on the left and the doctor's queue on the right](docs/screenshots/demo-laptop.png)

| Landing page | Doctor's side on a phone |
| --- | --- |
| <img src="docs/screenshots/landing.png" alt="Landing page with a Try the live demo button" width="560"> | <img src="docs/screenshots/demo-phone.png" alt="The doctor's queue on a 375 px wide phone" width="240"> |

## What it does

- **Booking by chat.** Choose a doctor, type a name, confirm. The patient can also ask for their status or cancel.
- **Live queue.** Call the next patient, finish, hold, resume or skip. Every open screen updates by itself.
- **Walk-ins.** Reception adds patients without a phone to the same numbered queue.
- **Breaks and wait times.** Waiting patients are told about a break. The estimate uses the doctor's last five visits that day.
- **Payments.** Pay at reception, or through Razorpay links once a clinic has keys.

In the public demo, WhatsApp messages and the payment are simulated, and the screen says so. Everything else runs the real code: the demo chat calls the same function as the WhatsApp webhook.

## Architecture

```mermaid
flowchart LR
  Patient[Patient on WhatsApp] --> Meta[Meta Cloud API]
  Meta -->|signed webhook| API
  Visitor[Demo visitor] -->|simulated chat| API
  Staff[Staff dashboard, React] <-->|REST and WebSocket| API
  subgraph Render[One Render web service]
    API[Express and Socket.IO]
    Site[Built React site]
  end
  API -->|clinics, staff, tokens| Mongo[(MongoDB)]
  API -->|counters, chat steps, limits, live events| Redis[(Redis)]
  API -->|replies| Meta
  Razorpay -->|signed webhook| API
```

## Engineering decisions

- **The database enforces the queue rules.** Unique indexes stop two patients from getting the same number and one doctor from having two current patients, even when requests arrive at the same moment. Redis hands out numbers quickly, and if it loses its counter the app rebuilds it from MongoDB. See [queueService.js](backend/src/services/queueService.js) and [Token.js](backend/src/models/Token.js).
- **Live events carry no patient data.** An event only says which doctor's queue changed, and the browser then fetches the queue again. A missed event does no harm, because every reconnect fetches the queue again. See [events.js](backend/src/services/events.js) and [useLive.js](frontend/src/hooks/useLive.js).
- **Demos cannot reach real clinics.** A visitor's token has its own audience and names one clinic, which must be marked as a demo. Each visitor gets a separate clinic that deletes itself after it expires. See [demo.js](backend/src/routes/demo.js) and [demoService.js](backend/src/services/demoService.js).
- **Nothing important lives in the server's memory.** The server can restart at any time without losing a booking.
- **Webhooks are verified** against the exact bytes received, and each WhatsApp message is handled once. See [webhookController.js](backend/src/controllers/webhookController.js).

## Measured results

| What | Result | Command |
| --- | --- | --- |
| From pressing Yes to the token on the doctor's side, live site | 1.02 to 1.48 s in 5 runs, measured from India on 29 December 2026 | `npx playwright test demo.spec.js --project=laptop --workers=1 --repeat-each=5 -g "book as a patient"` with `BASE_URL` set to the live site |
| Simultaneous bookings | 50 requests get 50 different numbers, 1 to 50 | `npm test` in `backend/` |

## Run it locally

You need Node.js 22 or newer. MongoDB and Redis are included as throwaway local servers, which are downloaded the first time.

```sh
git clone https://github.com/lukkydiwan/QueueSaathi.git
cd QueueSaathi/backend
npm ci
npm run db
```

Leave that running. Copy `backend/.env.example` to `backend/.env` and set:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27018/queuesaathi
REDIS_URL=redis://127.0.0.1:6380
JWT_SECRET=any-random-text-for-local-use
```

In a second terminal, from `backend/`:

```sh
npm run seed
npm run dev
```

In a third terminal, from `frontend/`:

```sh
npm ci
npm run dev
```

Open <http://localhost:5173>. The seed also creates logins for the staff pages at `/login`. They are for local use only:

| Role | Phone | PIN |
| --- | --- | --- |
| Admin | 919000000001 | 1111 |
| Dr. Sharma | 919000000002 | 2222 |
| Dr. Priya | 919000000003 | 3333 |

### Tests

Backend tests need `npm run db` running. Browser tests need the whole app running, or `BASE_URL` set to a deployed site.

```sh
cd backend && npm test
cd e2e && npm ci && npx playwright install chromium
npx playwright test --project=laptop --project=phone
```

GitHub Actions runs the backend tests and the frontend build on every push.

## Environment variables

[backend/.env.example](backend/.env.example) explains every variable.

| Variable | Needed |
| --- | --- |
| `MONGO_URI`, `JWT_SECRET` | Always |
| `REDIS_URL` | In production. Without it, local development keeps this data in memory |
| `TRUST_PROXY_HOPS` | When proxies sit in front of the app |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Only for real WhatsApp messages |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Only for online payments |

## Deploy to Render

1. In Render, choose **New > Blueprint** and select this repository. [render.yaml](render.yaml) describes a free web service and a free Redis.
2. Enter `MONGO_URI` when asked. Render creates the other required values.

## Connect a real WhatsApp number

1. Create an app at [Meta for Developers](https://developers.facebook.com) and add the WhatsApp product.
2. Set the four `WHATSAPP_` variables on the server.
3. In the app's WhatsApp configuration, set the webhook address to `https://your-domain/api/webhook`, enter your `WHATSAPP_VERIFY_TOKEN`, and subscribe to `messages`.
4. In the `clinics` collection, set the clinic's `whatsappNumber` to the same number in digits only, with the country code. Incoming messages are matched to a clinic by this number.

Do not run `npm run seed` on a public server without changing its PINs first, because they are published above.

## Known limits

- The free server sleeps when idle, and the free Redis does not save to disk. If Redis restarts, open demos lose their chat history. Tokens stay in MongoDB.
- There is no sign-up page. Clinics and staff are added with the seed script or directly in the database.
- One server sends messages for one WhatsApp number, because the access token is a server setting.
- WhatsApp only allows free-form messages within 24 hours of the patient's last message. Approved templates are not supported yet.
- The tests use a stand-in for WhatsApp. This version has not been run with live WhatsApp or Razorpay accounts.
- `vercel.json` is included, but the app has not been deployed to Vercel.

The [privacy policy](PRIVACY_POLICY.md) is part of this repository.
