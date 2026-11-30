"use client";

import { ChevronUp, Play } from "lucide-react";
import { useState, type ReactNode } from "react";

import { TrackPlayer } from "@/components/submissions/TrackPlayer";
import { trackThumbnailUrl } from "@/lib/embeds";
import { cn } from "@/lib/utils";

type TrackRowProps = {
  id: string;
  sourceType: string;
  mediaAssetId?: string | null;
  externalUrl?: string | null;
  trackTitle: string;
  artistName: string;
  canPlayFile?: boolean;
  // Small line under the title, e.g. "By Night Owl".
  meta?: ReactNode;
  // Right side of the row: vote buttons, a rank, a badge.
  actions?: ReactNode;
  // Under the row: vote result bar, host tools.
  footer?: ReactNode;
  // Rank or champion badge before the title.
  leading?: ReactNode;
  highlight?: boolean;
  className?: string;
};

const TILE_GRADIENTS = [
  "from-primary to-magenta",
  "from-cyan to-primary",
  "from-magenta to-[#ffb347]",
  "from-lime to-cyan",
  "from-primary to-cyan",
];

const SOURCE_LABELS: Record<string, string> = {
  YOUTUBE: "YouTube",
  SPOTIFY: "Spotify",
  SOUNDCLOUD: "SoundCloud",
};

function sourceLabel(sourceType: string) {
  if (sourceType.startsWith("FILE")) return "Upload";
  return SOURCE_LABELS[sourceType] ?? sourceType;
}

function tileGradient(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TILE_GRADIENTS[hash % TILE_GRADIENTS.length];
}

// One compact line per track. The player (an iframe or audio element) loads
// only when the viewer presses play, so a room with many tracks stays light.
export function TrackRow({
  id,
  sourceType,
  mediaAssetId,
  externalUrl,
  trackTitle,
  artistName,
  canPlayFile = true,
  meta,
  actions,
  footer,
  leading,
  highlight = false,
  className,
}: TrackRowProps) {
  const [open, setOpen] = useState(false);
  const thumbnail = trackThumbnailUrl(sourceType, externalUrl);
  const label = open
    ? `Hide the player for ${trackTitle}`
    : `Play ${artistName} — ${trackTitle}`;

  return (
    <div
      className={cn(
        "rounded-lg border bg-elevated p-3",
        highlight ? "border-lime/50 shadow-glow-cyan" : "border-border",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label={label}
          aria-expanded={open}
          className={cn(
            "group relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-md bg-gradient-to-br text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            tileGradient(id),
          )}
        >
          {thumbnail && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbnail}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
          )}
          <span className="relative grid size-8 place-items-center rounded-full bg-background/70 transition-transform group-hover:scale-110">
            {open ? (
              <ChevronUp className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4 translate-x-px" aria-hidden="true" />
            )}
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-2 font-bold text-foreground">
            {leading}
            <span className="truncate">{trackTitle}</span>
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {artistName} · {sourceLabel(sourceType)}
            {meta ? <> · {meta}</> : null}
          </p>
        </div>

        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>

      {open && (
        <TrackPlayer
          sourceType={sourceType}
          mediaAssetId={mediaAssetId}
          externalUrl={externalUrl}
          trackTitle={trackTitle}
          artistName={artistName}
          canPlayFile={canPlayFile}
        />
      )}

      {footer}
    </div>
  );
}
