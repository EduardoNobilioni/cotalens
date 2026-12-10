"use client";

import { useEffect, useState } from "react";

/** True when the viewport is at most `maxPx` wide. Starts false so server and first paint match. */
export function useMaxWidth(maxPx: number): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(`(max-width: ${maxPx}px)`);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [maxPx]);

  return matches;
}
