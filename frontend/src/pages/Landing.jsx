import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Notice from '../components/Notice.jsx';
import TokenSlip from '../components/TokenSlip.jsx';
import { errorMessage } from '../lib/api.js';
import { createDemo, readDemo } from '../lib/demo.js';

const GITHUB_URL = 'https://github.com/lukkydiwan/QueueSaathi';

const STEPS = [
  ['Book in the chat', 'You play the patient and book a token in a WhatsApp-style chat.'],
  ['Watch it arrive', 'Your token appears on the doctor’s dashboard as you book it.'],
  ['Call the patient', 'Call your token as the doctor, and the alert lands in the chat.'],
];

const SAMPLE = {
  tokenNumber: 5, patientName: 'Asha Verma', patientPhone: 'Booked on WhatsApp', source: 'whatsapp', paymentStatus: 'paid', status: 'waiting',
};

export default function Landing() {
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);

  async function tryDemo() {
    setStarting(true);
    setError(null);
    try {
      if (!readDemo()) await createDemo(); // otherwise carry on with the visitor's own demo
      navigate('/demo');
    } catch (err) {
      setError(errorMessage(err));
      setStarting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4">
        <p className="text-lg font-bold text-teal-800">QueueSaathi</p>
        <nav className="flex gap-1">
          <a href={GITHUB_URL} className="btn text-ink hover:bg-white">GitHub</a>
          <Link to="/login" className="btn text-ink hover:bg-white">Staff login</Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4">
        <div className="grid items-center gap-10 py-8 sm:py-14 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h1 className="text-balance text-3xl font-bold leading-tight sm:text-5xl sm:leading-[1.1]">
              Patients book a clinic token on WhatsApp, and doctors run the queue from one live screen.
            </h1>
            <button type="button" onClick={tryDemo} disabled={starting} className="btn-primary mt-8 min-h-[56px] w-full px-8 text-lg sm:w-auto">
              {starting ? 'Setting up your clinic…' : 'Try the live demo'}
            </button>
            <p className="mt-3 text-muted">No login or WhatsApp account needed.</p>
            {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
          </div>

          <div aria-hidden="true" className="rounded-2xl bg-[#efeae2] p-5">
            <div className="ml-auto w-fit rounded-xl bg-[#d9fdd3] px-3 py-2 shadow-sm">Yes</div>
            <div className="mt-2 w-fit rounded-xl bg-white px-3 py-2 shadow-sm">✅ <strong>Token booked!</strong><br />Token no: <strong>5</strong></div>
            <div className="mt-6"><TokenSlip token={SAMPLE} tone="current" /></div>
          </div>
        </div>

        <section aria-labelledby="how" className="border-t border-line py-10">
          <h2 id="how" className="text-xl font-bold">What you’ll do in the demo</h2>
          <ol className="mt-5 grid gap-4 sm:grid-cols-3">
            {STEPS.map(([title, text], index) => (
              <li key={title} className="card p-5">
                <span aria-hidden="true" className="text-2xl font-bold tabular-nums text-teal-700">{index + 1}</span>
                <h3 className="mt-1 font-semibold">{title}</h3>
                <p className="mt-1 text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-4 py-6 text-sm text-muted">
        The demo uses fictional patients and simulated messages. Its data is deleted after 24 hours.
      </footer>
    </div>
  );
}
