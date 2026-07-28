"use client";

// Fullscreen image preview for the media library — Download (Cloudinary
// fl_attachment) + Open original, closes on Esc / backdrop click.
import * as React from "react";
import { X, Download, ExternalLink } from "lucide-react";

export type LightboxImg = {
  url: string;
  name: string;
  direction: string;
  createdAt: string;
  bytes: number;
} | null;

function humanSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
/** Force a download by inserting Cloudinary's fl_attachment delivery flag. */
export function attachmentUrl(url: string) {
  return url.includes("/upload/") ? url.replace("/upload/", "/upload/fl_attachment/") : url;
}

export function MediaLightbox({ img, onClose }: { img: LightboxImg; onClose: () => void }) {
  React.useEffect(() => {
    if (!img) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [img, onClose]);
  if (!img) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute right-3 top-3 flex items-center gap-2"
      >
        <a
          href={attachmentUrl(img.url)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-sm text-white transition hover:bg-white/20"
        >
          <Download className="h-4 w-4" /> <span className="hidden sm:inline">Download</span>
        </a>
        <a
          href={img.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-sm text-white transition hover:bg-white/20"
        >
          <ExternalLink className="h-4 w-4" /> <span className="hidden sm:inline">Open</span>
        </a>
        <button
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg bg-white/10 p-2 text-white transition hover:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        onClick={(e) => e.stopPropagation()}
        src={img.url}
        alt=""
        className="max-h-[80vh] max-w-full rounded-lg object-contain"
      />
      <div onClick={(e) => e.stopPropagation()} className="mt-3 text-center text-sm text-white/80">
        {img.name && <span className="font-medium text-white">{img.name} · </span>}
        {img.direction && <>{img.direction === "in" ? "received" : "sent"} · </>}
        {shortDate(img.createdAt)} · {humanSize(img.bytes)}
      </div>
    </div>
  );
}
