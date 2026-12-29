/**
 * Wraps an async reload so that calls made while one is running share a single follow-up run.
 * Answers can then never arrive out of order, and a burst of events costs two requests at most.
 */
export function coalesce(reload) {
  let running = null;
  let again = false;
  return () => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await reload();
        } while (again);
      } finally {
        running = null;
      }
    })();
    return running;
  };
}
