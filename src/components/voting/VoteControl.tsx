"use client";

import { motion, useReducedMotion } from "framer-motion";
import { EyeOff, LoaderCircle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { getBrowserFingerprint } from "@/lib/fingerprint";
import { cn } from "@/lib/utils";
import { getVoteSplit } from "@/lib/votes";

type VoteChoice = "WIN" | "LOSS";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme: "dark";
      size: "flexible";
      appearance: "interaction-only";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type VoteControlProps = {
  code: string;
  submissionId: string;
  initialWinCount: number;
  initialLossCount: number;
  initialChoice?: VoteChoice;
  canVote: boolean;
  disabledReason?: string;
  turnstileSiteKey?: string;
  showCounts?: boolean;
  countsHiddenLabel?: string;
  votePath?: string;
  extraPayload?: Record<string, string>;
  contestId?: string;
  fingerprintRequired?: boolean;
  // "pick" (battles): one button that picks this track to win its matchup.
  // initialWinCount/initialLossCount are then this side's and the other
  // side's picks.
  mode?: "wl" | "pick";
  // Pick mode: the viewer already picked the other track of the matchup.
  pickedOtherSide?: boolean;
  // Voting on this item is over (e.g. a decided battle matchup): show the
  // result only, no buttons or hints.
  readOnly?: boolean;
  // Compact (track rows): a thin result line and the W/L pads side by side.
  compact?: boolean;
};

type VoteResponse = {
  error?: string;
  code?: string;
  winCount?: number;
  lossCount?: number;
  yourChoice?: VoteChoice;
  locked?: boolean;
};

export function VoteControl({
  code,
  submissionId,
  initialWinCount,
  initialLossCount,
  initialChoice,
  canVote,
  disabledReason,
  turnstileSiteKey,
  showCounts = true,
  countsHiddenLabel,
  votePath,
  extraPayload,
  contestId,
  fingerprintRequired = false,
  mode = "wl",
  pickedOtherSide = false,
  readOnly = false,
  compact = false,
}: VoteControlProps) {
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const pickMode = mode === "pick";
  const [winCount, setWinCount] = useState(initialWinCount);
  const [lossCount, setLossCount] = useState(initialLossCount);
  const [choice, setChoice] = useState<VoteChoice | undefined>(initialChoice);
  const [pending, setPending] = useState(false);
  // H23 P3.6: single source of truth for the "You voted W/L." confirmation.
  // Previously we rendered it twice — once via aria-live (set after cast) and
  // once via a {voteLocked && <p>…} block — which both visually duplicated
  // the line and announced it twice to screen readers. Seed `message` from
  // `initialChoice` so the confirmation persists across page refreshes.
  const [message, setMessage] = useState(
    pickMode
      ? initialChoice
        ? "You picked this track."
        : pickedOtherSide
          ? "You picked the other track."
          : ""
      : initialChoice
        ? `You voted ${initialChoice === "WIN" ? "W" : "L"}.`
        : "",
  );
  const [turnstileToken, setTurnstileToken] = useState("");
  const [fingerprint, setFingerprint] = useState("");
  const [fingerprintFailed, setFingerprintFailed] = useState(false);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetRef = useRef<string | null>(null);

  const { total, winPct, lossPct } = getVoteSplit({ winCount, lossCount });
  const needsTurnstile = Boolean(turnstileSiteKey);
  const voteLocked = Boolean(choice) || pickedOtherSide;
  const needsFingerprint = fingerprintRequired && canVote && !voteLocked;

  useEffect(() => {
    if (!needsFingerprint) return;

    let active = true;
    setFingerprintFailed(false);

    void getBrowserFingerprint()
      .then((visitorId) => {
        if (active) setFingerprint(visitorId);
      })
      .catch(() => {
        if (active) setFingerprintFailed(true);
      });

    return () => {
      active = false;
    };
  }, [needsFingerprint]);

  function renderTurnstile() {
    if (
      !turnstileSiteKey ||
      !window.turnstile ||
      !turnstileContainerRef.current ||
      turnstileWidgetRef.current
    ) {
      return;
    }

    turnstileWidgetRef.current = window.turnstile.render(
      turnstileContainerRef.current,
      {
        sitekey: turnstileSiteKey,
        theme: "dark",
        size: "flexible",
        appearance: "interaction-only",
        callback: setTurnstileToken,
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => {
          setTurnstileToken("");
          setMessage("Anti-bot verification failed. Try again.");
        },
      },
    );
  }

  useEffect(
    () => () => {
      if (turnstileWidgetRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetRef.current);
      }
    },
    [],
  );

  async function cast(nextChoice: VoteChoice) {
    if (
      !canVote ||
      pending ||
      voteLocked ||
      (needsFingerprint && !fingerprint) ||
      (needsTurnstile && !turnstileToken)
    ) {
      return;
    }

    setPending(true);
    setMessage("");

    try {
      const response = await fetch(votePath ?? `/api/channels/${code}/votes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId,
          choice: nextChoice,
          ...(contestId ? { contestId } : {}),
          ...(extraPayload ?? {}),
          ...(fingerprint ? { fingerprint } : {}),
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });
      const payload = (await response.json()) as VoteResponse;

      if (!response.ok || !payload.yourChoice) {
        // H20b: surface the "pick a contest" prompt explicitly so the user
        // doesn't get the generic error text when the room has multiple
        // active leaderboard contests and the caller didn't pass a contestId.
        if (payload.code === "CONTEST_REQUIRED") {
          setMessage(
            "Open a specific contest to vote — multiple contests are running here.",
          );
          return;
        }
        setMessage(payload.error ?? "Unable to record your vote.");
        return;
      }

      if (pickMode) {
        // The pick locks both tracks of the matchup and moves both counts:
        // re-render the page from the server.
        setChoice(payload.yourChoice);
        setMessage("You picked this track.");
        router.refresh();
        return;
      }
      // The server only sends counts the caller is allowed to see.
      if (payload.winCount !== undefined && payload.lossCount !== undefined) {
        setWinCount(payload.winCount);
        setLossCount(payload.lossCount);
      }
      setChoice(payload.yourChoice);
      setMessage(`You voted ${payload.yourChoice === "WIN" ? "W" : "L"}.`);
    } catch {
      setMessage("Unable to record your vote.");
    } finally {
      setPending(false);
      if (turnstileWidgetRef.current && window.turnstile) {
        window.turnstile.reset(turnstileWidgetRef.current);
        setTurnstileToken("");
      }
    }
  }

  return (
    <section
      className={
        compact
          ? pickMode
            ? "mt-3 border-t border-border pt-3"
            : "mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-3"
          : "mt-4 border-t border-border pt-4"
      }
      aria-label="Track voting"
    >
      {compact ? (
        showCounts ? (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface"
              role="img"
              aria-label={total === 0 ? "No votes yet" : `${winPct}% win, ${lossPct}% loss`}
            >
              <motion.div
                className={cn("h-full", total === 0 ? "bg-border" : "bg-lime")}
                initial={false}
                animate={{ width: total === 0 ? "0%" : `${winPct}%` }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.3, ease: "easeOut" }}
              />
            </div>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {pickMode
                ? total === 0
                  ? "No picks yet"
                  : `${winCount} of ${total} ${total === 1 ? "pick" : "picks"}`
                : total === 0
                  ? "No votes yet"
                  : `W ${winPct}% · ${total} ${total === 1 ? "vote" : "votes"}`}
            </span>
          </div>
        ) : null
      ) : showCounts ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[0.6875rem] font-bold tracking-[0.14em] text-muted-foreground uppercase">
              {pickMode ? "Crowd picks" : "Crowd verdict"}
            </p>
            <p className="font-mono text-xs text-muted-foreground">
              {pickMode
                ? `${winCount} of ${total} ${total === 1 ? "pick" : "picks"}`
                : `${total} ${total === 1 ? "vote" : "votes"}`}
            </p>
          </div>

          <div
            className="mt-3 overflow-hidden rounded-full border border-border bg-surface"
            role="img"
            aria-label={`${winPct}% win, ${lossPct}% loss`}
          >
            <div className="flex h-3">
              <motion.div
                className={cn(
                  "h-full bg-lime",
                  total === 0 && "bg-muted-foreground",
                )}
                initial={false}
                animate={{ width: `${winPct}%` }}
                transition={
                  reduceMotion ? { duration: 0 } : { duration: 0.3, ease: "easeOut" }
                }
              />
              <motion.div
                className={cn(
                  "h-full",
                  pickMode ? "bg-border" : "bg-magenta",
                  total === 0 && "bg-border",
                )}
                initial={false}
                animate={{ width: `${lossPct}%` }}
                transition={
                  reduceMotion ? { duration: 0 } : { duration: 0.3, ease: "easeOut" }
                }
              />
            </div>
          </div>

          {pickMode ? (
            <p className="mt-2 font-mono text-xs font-bold text-muted-foreground">
              {total === 0 ? "No picks yet" : `${winPct}% of picks`}
            </p>
          ) : (
            <div className="mt-2 flex items-center justify-between font-mono text-xs font-bold">
              <span className={total === 0 ? "text-muted-foreground" : "text-lime"}>
                {total === 0 ? "No votes yet" : `W ${winPct}%`}
              </span>
              <span className={total === 0 ? "text-muted-foreground" : "text-magenta"}>
                {total === 0 ? "" : `L ${lossPct}%`}
              </span>
            </div>
          )}
        </>
      ) : (
        countsHiddenLabel && (
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <EyeOff className="size-3.5 text-cyan" aria-hidden="true" />
            {countsHiddenLabel}
          </p>
        )
      )}

      {readOnly ? null : pickMode ? (
        <div className={compact ? (showCounts ? "mt-3" : "") : "mt-4"}>
          <Button
            type="button"
            className={cn("w-full", choice === "WIN" && "disabled:border-lime disabled:bg-lime disabled:text-background")}
            variant={choice === "WIN" ? "lime" : "outline"}
            aria-pressed={choice === "WIN"}
            disabled={
              !canVote ||
              pending ||
              voteLocked ||
              (needsFingerprint && !fingerprint) ||
              (needsTurnstile && !turnstileToken)
            }
            onClick={() => void cast("WIN")}
          >
            {pending ? (
              <LoaderCircle className="motion-safe:animate-spin" />
            ) : choice === "WIN" ? (
              "Your pick"
            ) : (
              "Pick this track"
            )}
          </Button>
        </div>
      ) : (
      <div className={cn(compact ? "ml-auto flex shrink-0 gap-2" : "mt-4 grid grid-cols-2 gap-3")}>
        <Button
          type="button"
          className={cn(compact && "min-w-16", choice === "WIN" && "disabled:border-lime disabled:bg-lime disabled:text-background")}
          variant={choice === "WIN" ? "lime" : "outline"}
          aria-label="Vote Win"
          aria-pressed={choice === "WIN"}
          disabled={
            !canVote ||
            pending ||
            voteLocked ||
            (needsFingerprint && !fingerprint) ||
            (needsTurnstile && !turnstileToken)
          }
          onClick={() => void cast("WIN")}
        >
          {pending ? <LoaderCircle className="motion-safe:animate-spin" /> : "W"}
        </Button>
        <Button
          type="button"
          variant="outline"
          aria-label="Vote Loss"
          aria-pressed={choice === "LOSS"}
          className={cn(
            compact && "min-w-16",
            choice === "LOSS" &&
              "border-magenta bg-magenta/15 text-magenta shadow-glow-magenta disabled:border-magenta disabled:bg-magenta/15 disabled:text-magenta",
          )}
          disabled={
            !canVote ||
            pending ||
            voteLocked ||
            (needsFingerprint && !fingerprint) ||
            (needsTurnstile && !turnstileToken)
          }
          onClick={() => void cast("LOSS")}
        >
          {pending ? <LoaderCircle className="motion-safe:animate-spin" /> : "L"}
        </Button>
      </div>
      )}

      {needsFingerprint && (
        <p
          role="status"
          className={cn(
            compact ? "basis-full inline-flex items-center gap-2 text-xs" : "mt-3 inline-flex items-center gap-2 text-xs",
            fingerprintFailed ? "text-magenta" : "text-muted-foreground",
          )}
        >
          <ShieldCheck className="size-3.5 text-cyan" aria-hidden="true" />
          {fingerprintFailed
            ? "Device check unavailable. Refresh or sign in to vote."
            : fingerprint
              ? "Device check ready."
              : "Checking this device..."}
        </p>
      )}

      {turnstileSiteKey && canVote && (
        <>
          <Script
            src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
            strategy="afterInteractive"
            onReady={renderTurnstile}
          />
          <div ref={turnstileContainerRef} className="mt-4 min-h-16" />
          <p className="mt-2 inline-flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5 text-cyan" aria-hidden="true" />
            {turnstileToken
              ? "Anti-bot check ready."
              : "Complete the anti-bot check to vote."}
          </p>
        </>
      )}

      {!readOnly && !canVote && disabledReason && (
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {disabledReason}
        </p>
      )}
      <p
        aria-live="polite"
        className={cn(
          "text-sm",
          readOnly || compact
            ? message
              ? compact && !pickMode
                ? "basis-full"
                : "mt-3"
              : "hidden"
            : "mt-3 min-h-5",
          message.includes("Unable") ||
            message.includes("failed") ||
            message.includes("Too many")
            ? "text-magenta"
            : "text-cyan",
        )}
      >
        {message}
      </p>
    </section>
  );
}
