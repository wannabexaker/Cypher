import type { Metadata } from "next";
import Link from "next/link";
import { RadioTower } from "lucide-react";

import { StatusScreen } from "@/components/layout/StatusScreen";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Not found",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <StatusScreen
      icon={<RadioTower aria-hidden="true" />}
      kicker="404 · No signal"
      title={
        <>
          Nothing on this <span className="text-gradient">frequency</span>
        </>
      }
      message="This page or room does not exist. Rooms are deleted after 15 days without activity, so an old link may have expired. Check the code with the host."
      actions={
        <Link href="/join" className={buttonVariants({ variant: "gradient", size: "lg" })}>
          Enter a room code
        </Link>
      }
    />
  );
}
