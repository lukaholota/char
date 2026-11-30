"use client";

import { useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { findMediaVideoUrl } from "@/lib/media-url";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type Props = { stillUrl: string | null; label?: string; className?: string; style?: CSSProperties; children: ReactNode };

/// Нерухомий кадр лишається в розмітці невидимим: він тримає розмір, onLoad і перевірку прозорості, а відео грає поверх.
export function LoopingMediaVideo({ stillUrl, label, className, style, children }: Props) {
  const videoUrl = findMediaVideoUrl(stillUrl);
  const isMotionAllowed = useSyncExternalStore(subscribeToMotionPreference, isMotionAllowedNow, () => false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!videoUrl || !stillUrl || !isMotionAllowed || failedUrl === videoUrl || !canDrawVideo(videoUrl)) return children;
  return (
    <>
      <div className="invisible contents">{children}</div>
      <video
        src={videoUrl}
        poster={stillUrl}
        autoPlay
        loop
        muted
        playsInline
        disablePictureInPicture
        preload="auto"
        role={label ? "img" : undefined}
        aria-label={label || undefined}
        aria-hidden={label ? undefined : true}
        className={className}
        style={style}
        onError={() => setFailedUrl(videoUrl)}
      />
    </>
  );
}

function subscribeToMotionPreference(onChange: () => void) {
  const query = window.matchMedia?.(REDUCED_MOTION_QUERY);
  query?.addEventListener?.("change", onChange);
  return () => query?.removeEventListener?.("change", onChange);
}

function isMotionAllowedNow(): boolean {
  return !window.matchMedia?.(REDUCED_MOTION_QUERY).matches;
}

// shortcut: WebKit (Safari, усі браузери iOS) малює прозорий VP9 чорним тлом, тож WebM там лишається кадром; повноцінно — окрема копія HEVC з альфою.
function canDrawVideo(videoUrl: string): boolean {
  const userAgent = navigator.userAgent;
  const isWebKitOnly = /AppleWebKit/.test(userAgent) && !/Chrome|Chromium|Android/.test(userAgent);
  return !(isWebKitOnly && videoUrl.endsWith(".webm"));
}
