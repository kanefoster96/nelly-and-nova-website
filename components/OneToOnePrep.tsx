import { oneToOnePage } from "@/config/site";

/** "How to prepare for your 1-1 session": open Q&A with its own anchor (#prepare). */
export function OneToOnePrep() {
  const { id, heading, items } = oneToOnePage.prepare;
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-28 bg-ink py-20 sm:py-28">
      <div className="mx-auto max-w-2xl px-4 sm:px-6">
        <h2 id={`${id}-heading`} className="display-heading text-3xl text-paper sm:text-4xl">
          {heading}
        </h2>
        <dl className="mt-10 space-y-4">
          {items.map((item) => (
            <div key={item.q} className="rounded-3xl bg-white/[0.04] px-6 py-6">
              <dt className="text-base font-semibold text-paper sm:text-lg">{item.q}</dt>
              <dd className="mt-3 text-paper/80">{item.a}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
