import { cn } from "@/lib/utils";

/** The A / B marker that tells the two compared runs apart everywhere on the page. */
export function RunTag({ tag, className }: { tag: "A" | "B"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded text-xs font-bold text-white",
        tag === "A" ? "bg-primary" : "bg-browser",
        className,
      )}
    >
      <span className="sr-only">Ajo </span>
      {tag}
    </span>
  );
}
