import Link from "next/link";
import { areas } from "@/config/areas";

/** A short line on the in person service pages pointing to /areas. */
export function AreasLink({ service }: { service: string }) {
  const names = areas.map((a) => a.name);
  const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return (
    <section className="bg-ink px-4 pb-20 sm:px-6">
      <p className="mx-auto max-w-2xl text-center text-paper/80">
        We offer {service} in {list}.{" "}
        <Link href="/areas" className="font-semibold text-paper underline decoration-white/30 underline-offset-4 hover:text-accent">
          See the areas we serve
        </Link>
        .
      </p>
    </section>
  );
}
