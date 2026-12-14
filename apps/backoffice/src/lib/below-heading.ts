import { useEffect, useState } from "react";

/**
 * Where a bar sits to stay just under the screen's own heading as the page scrolls: the heading is held 5.75rem from the
 * top (index.css) and its background reaches 0.75rem below it.
 */
export function useBelowHeading() {
  const [top, setTop] = useState<string>();
  useEffect(() => {
    const heading = document.querySelector<HTMLElement>("main > div > header:has(h1), main > header:has(h1)");
    if (!heading) return;
    const read = () => setTop(`calc(5.75rem + ${heading.offsetHeight}px + 0.75rem)`);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(heading);
    return () => watch.disconnect();
  }, []);
  return top;
}
