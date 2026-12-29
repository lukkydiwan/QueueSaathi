# QueueSaathi

QueueSaathi lets a patient reserve a clinic queue token through a WhatsApp conversation. The doctor sees the booking on a live dashboard and can call the next patient. A built-in browser simulator lets you try both sides locally with sample data.

## Try a booking

Once the app is running, open these two tabs side by side.

| Patient simulator | Staff dashboard |
| --- | --- |
| [Open test chat](http://localhost:5000/test/chat) | [Open staff login](http://localhost:5173/login) |
| Select **Demo Clinic** and keep the sample patient number. | Sign in as **Dr. Sharma** with phone `919000000002` and PIN `2222`. |

1. In the chat, tap **BOOK**. The clinic replies with its list of doctors.
2. Tap **1** for Dr. Sharma. Type a sample full name such as **Asha Demo** and press Enter.
3. Tap **YES**. The chat returns a token number and asks the patient to pay ₹200 at reception. The seeded clinic uses manual payment, so the demo requires no transaction.
4. Look for **Asha Demo** in Dr. Sharma’s queue. Send **STATUS** in the chat to see how many waiting patients are ahead.
5. With Asha first in the queue, click **Call Next Patient** on the dashboard. Send **STATUS** again to see that the patient is being called.

To demonstrate two patients, change **Your number** after the first booking and repeat the flow with another sample name. **CANCEL** cancels a waiting token. **Reset** clears the chat history and the current number’s conversation session. A booked token stays in the database.

## Run locally

Use Node.js 22 LTS with npm, Git, and a running MongoDB server. The example below uses a dedicated local demo database. Redis is optional for a single-process demo. Simulated WhatsApp replies stay in memory and need no Meta or Razorpay credentials.

### 1. Install the backend

```sh
git clone https://github.com/lukkydiwan/QueueSaathi.git
cd QueueSaathi/backend
npm ci
```

Create a file named `.env` in the **backend** directory and paste the following settings. Use your own random value for `JWT_SECRET`. If MongoDB runs elsewhere, update the connection string to point to a dedicated demo database.

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/queuesaathi_demo
JWT_SECRET=replace-with-a-random-local-secret
WHATSAPP_TEST_MODE=true
FRONTEND_URL=http://localhost:5173
PORT=5000
```

### 2. Seed the clinic and start the backend

With MongoDB running, execute these commands from `backend/`:

```sh
npm run seed
npm start
```

Seed once for a fresh demo. Re-running the seed replaces the Demo Clinic and its three staff accounts and gives the clinic and doctors new IDs. Leave the backend running. [Check backend health](http://localhost:5000/health) should return `{"status":"ok"}`.

### 3. Start the staff dashboard

Open a second terminal at the **repository root**:

```sh
cd frontend
npm ci
npm run dev -- --port 5173 --strictPort
```

Use the two links under **Try a booking**. Port 5173 serves the React staff app. Port 5000 serves the patient simulator and API.

### Demo accounts

| Role | Phone | PIN |
| --- | --- | --- |
| Clinic admin | 919000000001 | 1111 |
| Dr. Sharma, General Physician | 919000000002 | 2222 |
| Dr. Priya, Pediatrics | 919000000003 | 3333 |

Use the seed accounts and test mode only with sample data in a local development environment. The simulator exposes test endpoints without staff authentication.

## How it works

- **Patient conversation** — The simulator and incoming WhatsApp webhook use the same booking handler. It tracks doctor selection, patient name and confirmation.
- **Queue and storage** — Express and Mongoose store clinics, staff and tokens in MongoDB. Redis manages booking sessions and counters, with an in-memory fallback for local use.
- **Staff dashboard** — React and Vite serve the interface. Socket.IO delivers queue events so a doctor can see a new booking while the patient is still in the chat.
- **Payments** — The sample clinic records manual payment at reception. The backend also supports payment exemptions and Razorpay payment links for configured clinics.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The page asks for a staff PIN when you want to book | Open the backend URL `http://localhost:5000/test/chat`. The staff app has a separate entry point. |
| Test chat returns “Test mode is disabled” | Set `WHATSAPP_TEST_MODE=true` in `backend/.env` and restart the backend from that directory. |
| Clinic list is empty | Open [the test clinic list](http://localhost:5000/test/clinics). If it returns an empty array, seed the same demo database the backend uses and reload the chat. |
| Seeding fails or the health URL refuses the connection | Check that MongoDB is running and reachable at `MONGO_URI`. The backend starts listening after it connects. |
| Chat works but the dashboard is empty | Check the selected doctor. Chat option **1** books Dr. Sharma and **2** books Dr. Priya. Sign out and back in if the demo was reseeded. |

The project’s [privacy policy](PRIVACY_POLICY.md) is included in the repository.
