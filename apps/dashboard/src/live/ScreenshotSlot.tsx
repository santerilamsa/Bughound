import { cn } from "@/lib/utils";

/**
 * Where a Playwright screenshot goes. The events only say that an image was
 * taken; showing it needs the server to serve the run's output folder.
 */
export function ScreenshotSlot({ name, className }: { name: string; className?: string }) {
  return (
    <figure className={cn("overflow-hidden rounded-md border border-border bg-muted", className)}>
      {/* A browser window outline, in the agents' 1280×800 viewport ratio. */}
      <div className="flex aspect-[16/10] flex-col" aria-hidden="true">
        <div className="flex gap-1 border-b border-border px-2 py-1.5">
          <span className="size-1.5 rounded-full bg-muted-foreground/40" />
          <span className="size-1.5 rounded-full bg-muted-foreground/40" />
          <span className="size-1.5 rounded-full bg-muted-foreground/40" />
        </div>
        <div className="grid flex-1 place-items-center text-xs text-muted-foreground">Kuvakaappaus</div>
      </div>
      <figcaption className="truncate border-t border-border bg-card px-2 py-1 font-mono text-xs">{name}</figcaption>
    </figure>
  );
}
