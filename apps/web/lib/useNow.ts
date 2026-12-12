"use client";

import { useEffect, useState } from "react";

/** Unix seconds, ticking every `everyMs`. 0 until mounted, so prerendered HTML never holds a time. */
export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const t = setInterval(tick, everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
