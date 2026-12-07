"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  getProviderUrl,
  hasSession,
  OAUTH_MESSAGES,
  OAUTH_START_TIMEOUT_MS,
} from "@/lib/oauth-start";

// Survives a full reload, for browsers that rebuild the page on Back.
const LEFT_KEY = "cypher:oauth-left";

// Lets a redirect that is already under way win over "not completed".
const RETURN_GRACE_MS = 800;

function markLeft(left: boolean) {
  try {
    if (left) sessionStorage.setItem(LEFT_KEY, "1");
    else sessionStorage.removeItem(LEFT_KEY);
  } catch {
    // Storage can be blocked; the in-page events still work.
  }
}

function cameBack() {
  try {
    const entry = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    return (
      sessionStorage.getItem(LEFT_KEY) !== null && entry?.type === "back_forward"
    );
  } catch {
    return false;
  }
}

/**
 * Runs a Twitch/Google sign-in and always ends it. The provider's page belongs
 * to another site, so its closing cannot be observed; coming back to this page
 * can. On return the session decides: signed in goes on to `redirectTo`,
 * otherwise the button is released with a message.
 */
export function useOAuthSignIn<Provider extends string>({
  redirectTo,
  onStart,
  onStop,
}: {
  redirectTo: string;
  onStart?: () => void;
  onStop?: () => void;
}) {
  const [pending, setPending] = useState<Provider | null>(null);
  const [message, setMessage] = useState("");
  const attempt = useRef<{
    phase: "starting" | "redirecting" | "away" | "checking";
    abort: AbortController;
    timer: number;
  } | null>(null);
  const onStopRef = useRef(onStop);
  useEffect(() => {
    onStopRef.current = onStop;
  });

  const stop = useCallback((text: string) => {
    const current = attempt.current;
    if (current) {
      window.clearTimeout(current.timer);
      current.abort.abort();
    }
    attempt.current = null;
    markLeft(false);
    setPending(null);
    setMessage(text);
    onStopRef.current?.();
  }, []);

  useEffect(() => {
    function left() {
      const current = attempt.current;
      if (current?.phase !== "redirecting") return;
      // The limit is for reaching the provider, not for time spent there.
      window.clearTimeout(current.timer);
      current.phase = "away";
    }

    async function returned() {
      const current = attempt.current;
      if (current?.phase !== "away") return;
      current.phase = "checking";
      const [signedIn] = await Promise.all([
        hasSession(),
        new Promise((resolve) => setTimeout(resolve, RETURN_GRACE_MS)),
      ]);
      if (attempt.current !== current) return;
      if (signedIn) {
        markLeft(false);
        window.location.assign(redirectTo);
        return;
      }
      window.stop();
      stop(OAUTH_MESSAGES.incomplete);
    }

    const onVisibility = () =>
      document.visibilityState === "hidden" ? left() : void returned();
    const onReturn = () => void returned();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", left);
    window.addEventListener("blur", left);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", left);
      window.removeEventListener("blur", left);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [redirectTo, stop]);

  // Back to a rebuilt page: nothing is pending, but the visitor still gets
  // told (or sent on, if the sign-in did go through).
  useEffect(() => {
    if (!cameBack()) {
      markLeft(false);
      return;
    }
    let active = true;
    void hasSession().then((signedIn) => {
      if (!active) return;
      markLeft(false);
      if (attempt.current) return;
      if (signedIn) window.location.assign(redirectTo);
      else setMessage(OAUTH_MESSAGES.incomplete);
    });
    return () => {
      active = false;
    };
  }, [redirectTo]);

  async function start(provider: Provider) {
    if (attempt.current) return;
    const current = {
      phase: "starting" as "starting" | "redirecting" | "away" | "checking",
      abort: new AbortController(),
      timer: 0,
    };
    current.timer = window.setTimeout(() => {
      if (attempt.current !== current) return;
      // Drop a redirect still loading, or it would jump away after the message.
      window.stop();
      stop(OAUTH_MESSAGES.timeout);
    }, OAUTH_START_TIMEOUT_MS);
    attempt.current = current;
    onStart?.();
    setMessage("");
    setPending(provider);

    try {
      const url = await getProviderUrl(provider, redirectTo, current.abort.signal);
      if (attempt.current !== current) return;
      current.phase = "redirecting";
      markLeft(true);
      window.location.assign(url);
    } catch {
      // A timeout has already ended this attempt with its own message.
      if (attempt.current === current) stop(OAUTH_MESSAGES.failed);
    }
  }

  return { pending, message, start };
}
