import { useEffect, useRef, useState } from "react";

/**
 * Tracks whether an element is near the viewport. Falls back to `true` where
 * IntersectionObserver is unavailable so content is never hidden.
 */
export function useInView<T extends Element>({ rootMargin = "0px", initial = true } = {}) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(typeof IntersectionObserver === "undefined" ? true : initial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);
  return { ref, inView };
}
