import { AlertTriangle } from 'lucide-react';

/**
 * Shows a loading or error state until every required resource has loaded once.
 * After that it renders its children; a failed background refresh shows a banner above them
 * instead of discarding what is already on screen.
 */
export default function ResourceGate({ need, label = 'your data', children }) {
  const pending = need.filter((resource) => !resource.loaded);
  const failed = need.find((resource) => resource.error);

  if (pending.length > 0 && !failed) {
    return (
      <div className="resource-state" role="status" aria-busy="true" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        Loading {label}…
      </div>
    );
  }

  if (pending.length > 0 && failed) {
    return (
      <div className="resource-state resource-error" role="alert">
        <AlertTriangle size={20} aria-hidden="true" />
        <div>
          <strong>We couldn’t load {label}.</strong>
          <p>{failed.error}</p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => pending.forEach((resource) => resource.retry())}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <>
      {failed && (
        <div className="resource-state resource-error" role="alert">
          <AlertTriangle size={20} aria-hidden="true" />
          <div>
            <strong>Some information may be out of date.</strong>
            <p>{failed.error}</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={failed.retry}>
            Refresh
          </button>
        </div>
      )}
      {children}
    </>
  );
}
