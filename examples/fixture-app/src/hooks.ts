import { useEffect, useState } from 'react';

// LEAK (cross-file): a custom hook that starts an interval and never clears it.
export function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setInterval(() => setNow(Date.now()), 1000);
  }, []);
  return now;
}
