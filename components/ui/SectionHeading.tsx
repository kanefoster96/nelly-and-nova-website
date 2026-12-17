import { Reveal } from "./Reveal";

type SectionHeadingProps = {
  /** id on the heading itself, for aria-labelledby. */
  id?: string;
  eyebrow?: string;
  /** Each string renders on its own line (for stacked display titles). */
  lines: string[];
  as?: "h1" | "h2";
  align?: "left" | "center";
  /** "md" for single-line section titles, "xl" for big stacked titles. */
  size?: "md" | "xl";
  className?: string;
  /** Show straight away (the top of a page), with no fade. */
  immediate?: boolean;
};

const sizes = {
  md: "text-4xl sm:text-5xl",
  xl: "text-[clamp(2.25rem,10vw,4.25rem)]",
};

export function SectionHeading({
  id,
  eyebrow,
  lines,
  as = "h2",
  align = "left",
  size = "md",
  className = "",
  immediate = false,
}: SectionHeadingProps) {
  const Tag = as;
  return (
    <Reveal immediate={immediate} className={`${align === "center" ? "text-center" : ""} ${className}`}>
      {eyebrow && (
        <p className="mb-4 text-xs font-semibold uppercase tracking-[0.3em] text-accent">
          {eyebrow}
        </p>
      )}
      <Tag id={id} className={`display-heading text-paper ${sizes[size]}`}>
        {lines.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </Tag>
    </Reveal>
  );
}
