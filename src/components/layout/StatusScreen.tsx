import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";

type StatusScreenProps = {
  icon: ReactNode;
  kicker: string;
  title: ReactNode;
  message: string;
  // Extra actions next to the "Home" link (e.g. "Try again", "Enter a code").
  actions?: ReactNode;
};

// Full-page message in the app's own style, for not-found and error states.
export function StatusScreen({ icon, kicker, title, message, actions }: StatusScreenProps) {
  return (
    <main id="main-content" className="surface-grid min-h-svh bg-background">
      <div className="section-shell flex min-h-svh items-center py-12">
        <section className="mx-auto w-full max-w-2xl rounded-xl border border-border bg-elevated/95 p-5 shadow-panel sm:p-10">
          <span className="flex size-14 items-center justify-center rounded-full border border-primary/40 bg-primary/15 text-primary-glow shadow-glow-primary">
            {icon}
          </span>
          <p className="section-kicker mt-6">{kicker}</p>
          <h1 className="display-text mt-4 text-[clamp(3rem,11vw,5.5rem)] leading-[0.88] text-foreground">
            {title}
          </h1>
          <p className="mt-5 max-w-xl leading-7 text-muted-foreground">{message}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {actions}
            <Link href="/" className={buttonVariants({ variant: "outline", size: "lg" })}>
              Home
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
