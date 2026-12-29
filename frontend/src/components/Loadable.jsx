import Notice from './Notice.jsx';

/** Shows a loading or error state until there is data, and keeps showing old data if a reload fails. */
export default function Loadable({ data, error, onRetry, children }) {
  const retry = <button type="button" onClick={onRetry} className="btn-secondary">Try again</button>;
  if (!data) {
    return error
      ? <Notice tone="error" action={retry}>{error}</Notice>
      : <p role="status" className="py-12 text-center text-sm text-muted">Loading the queue…</p>;
  }
  return (
    <>
      {error && <div className="mb-4"><Notice tone="error" action={retry}>{error} You may be seeing an older queue.</Notice></div>}
      {children}
    </>
  );
}
