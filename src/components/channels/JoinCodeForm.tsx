"use client";

import { ArrowRight, Radio } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeChannelCode } from "@/lib/channel-code";
import { submitWith } from "@/lib/form-submit";
import { cn } from "@/lib/utils";

type JoinCodeFormProps = {
  // Compact: the small card on the landing hero.
  compact?: boolean;
  className?: string;
};

export function JoinCodeForm({ compact = false, className }: JoinCodeFormProps) {
  const router = useRouter();
  const fieldId = useId();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(formData: FormData) {
    const code = normalizeChannelCode(String(formData.get("code") ?? ""));
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      setError("Enter a valid 6-character room code.");
      return;
    }

    // Check the room exists before leaving the page, so a mistyped code gets
    // an answer here instead of a dead end.
    setError("");
    setPending(true);
    try {
      const response = await fetch(`/api/channels/${code}/contests`, {
        cache: "no-store",
      });
      if (response.status === 404) {
        setError("No room uses that code. Check it with the host.");
        return;
      }
    } catch {
      // Offline or a hiccup: let the room page answer instead.
    } finally {
      setPending(false);
    }
    router.push(`/c/${code}`);
  }

  const helpId = `${fieldId}-help`;
  const errorId = `${fieldId}-error`;

  return (
    <form
      onSubmit={submitWith(handleSubmit)}
      className={cn(compact ? "" : "mt-8", className)}
      noValidate
    >
      <label
        htmlFor={fieldId}
        className={cn(
          "mb-2 block font-mono font-bold uppercase",
          compact
            ? "text-[0.6875rem] tracking-[0.16em] text-muted-foreground"
            : "text-xs tracking-[0.16em] text-cyan",
        )}
      >
        {compact ? "Join code" : "Room code"}
      </label>
      <div className={cn("flex gap-3", compact ? "flex-col" : "flex-col sm:flex-row")}>
        <div className="relative flex-1">
          <Radio
            className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-primary-glow"
            aria-hidden="true"
          />
          <Input
            id={fieldId}
            name="code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={10}
            className={cn(
              "pl-11 font-mono tracking-[0.24em] uppercase",
              compact ? "h-12 text-base" : "h-14 text-lg",
            )}
            placeholder="7K2P9X"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : compact ? undefined : helpId}
          />
        </div>
        <Button
          type="submit"
          variant="gradient"
          size={compact ? "sm" : "lg"}
          className={compact ? "w-full" : undefined}
          disabled={pending}
        >
          {pending ? "Checking…" : compact ? "Enter a room" : "Enter room"}
          <ArrowRight />
        </Button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-3 text-sm text-magenta">
          {error}
        </p>
      ) : (
        !compact && (
          <p id={helpId} className="mt-3 text-sm text-muted-foreground">
            Spaces and dashes are removed automatically.
          </p>
        )
      )}
    </form>
  );
}
