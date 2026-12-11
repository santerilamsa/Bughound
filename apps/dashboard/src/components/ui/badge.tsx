import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-xs font-semibold", {
  variants: {
    variant: {
      neutral: "bg-muted text-muted-foreground",
      running: "bg-browser/12 text-primary",
      ok: "bg-ok/12 text-ok",
      warn: "bg-warn/12 text-warn",
      bug: "bg-bug/12 text-bug",
      critical: "bg-bug text-white",
    },
  },
  defaultVariants: { variant: "neutral" },
});

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

export function Badge({ className, variant, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
