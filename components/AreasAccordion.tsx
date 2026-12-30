"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PlusIcon, MinusIcon } from "./ui/Icons";

export type AreaItem = { id: string; name: string; content: ReactNode };

/**
 * The Areas page list: each area is a button that opens its details below it.
 * All start closed, but every panel is in the page HTML (just hidden), so
 * search engines still read it. A link to /areas#whitley-bay (the old Wix
 * pages redirect to these) opens that area and scrolls it gently into view,
 * on first load and whenever the hash changes, including Back and Forward.
 */
export function AreasAccordion({ items }: { items: AreaItem[] }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const openFromHash = useCallback(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id || !items.some((a) => a.id === id)) return;
    setOpen((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    // Wait for the panel to render, then glide the area to just under the nav.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      }),
    );
  }, [items]);

  useEffect(() => {
    // After the first paint, so a landing like /areas#backworth opens that area.
    const first = requestAnimationFrame(openFromHash);
    window.addEventListener("hashchange", openFromHash);
    window.addEventListener("popstate", openFromHash);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("hashchange", openFromHash);
      window.removeEventListener("popstate", openFromHash);
    };
  }, [openFromHash]);

  return (
    <ul className="flex flex-col gap-3">
      {items.map((a) => {
        const isOpen = open.has(a.id);
        const panelId = `${a.id}-panel`;
        return (
          <li key={a.id} id={a.id} className="scroll-mt-28 overflow-hidden rounded-3xl bg-white/[0.04]">
            <h2>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(a.id)}
                className="flex min-h-[56px] w-full items-center justify-between gap-4 px-6 py-4 text-left"
              >
                <span className="text-base font-medium text-paper sm:text-lg">
                  <span className="sr-only">Dog training in </span>
                  {a.name}
                </span>
                <span className="shrink-0 text-paper/80" aria-hidden="true">
                  {isOpen ? <MinusIcon width={22} height={22} /> : <PlusIcon width={22} height={22} />}
                </span>
              </button>
            </h2>
            <div id={panelId} role="region" aria-label={`Dog training in ${a.name}`} hidden={!isOpen} className="px-6 pb-6">
              {a.content}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
