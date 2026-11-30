"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";

import { StatusScreen } from "@/components/layout/StatusScreen";
import { Button } from "@/components/ui/button";

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      icon={<TriangleAlert aria-hidden="true" />}
      kicker="Something broke"
      title={
        <>
          Lost the <span className="text-gradient">beat</span>
        </>
      }
      message={
        error.digest
          ? `This page hit an error on our side. Try again in a moment. If it keeps happening, mention code ${error.digest}.`
          : "This page hit an error on our side. Try again in a moment."
      }
      actions={
        <Button type="button" variant="gradient" size="lg" onClick={reset}>
          Try again
        </Button>
      }
    />
  );
}
