import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <h1 className="text-2xl font-bold">This page doesn’t exist</h1>
      <Link to="/" className="btn-primary mt-6">Go to the home page</Link>
    </main>
  );
}
