"use client";

// WhatsApp-style voice/audio player used inside chat bubbles: round play
// button, seekable shadcn Slider, elapsed/total time and a 1×/1.5×/2× speed
// chip. Replaces the clunky native <audio controls> UI (the <audio> element
// stays, hidden, as the actual playback engine).
import * as React from "react";
import { Slider } from "@/components/ui/slider";
import { Play, Pause, Mic } from "lucide-react";

const RATES = [1, 1.5, 2];

function fmt(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VoicePlayer({ src }: { src: string }) {
  const audioRef = React.useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = React.useState(false);
  const [dur, setDur] = React.useState(0);
  const [pos, setPos] = React.useState(0);
  const [rateIdx, setRateIdx] = React.useState(0);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  };

  const cycleRate = () => {
    const next = (rateIdx + 1) % RATES.length;
    setRateIdx(next);
    if (audioRef.current) audioRef.current.playbackRate = RATES[next];
  };

  // Streamed recordings (webm/ogg) often report Infinity until forced to the
  // end once — the standard seek-to-huge trick makes the real duration appear.
  const onMeta = () => {
    const a = audioRef.current;
    if (!a) return;
    if (Number.isFinite(a.duration)) setDur(a.duration);
    else {
      const fix = () => {
        a.currentTime = 0;
        setDur(a.duration);
        a.removeEventListener("seeked", fix);
      };
      a.addEventListener("seeked", fix);
      a.currentTime = 1e10;
    }
  };

  return (
    <div
      className="flex w-[270px] max-w-full items-center gap-2 py-1"
      style={{ "--primary": "#00a884" } as React.CSSProperties}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]">
        <Mic className="h-4 w-4" />
      </span>
      <button
        onClick={toggle}
        aria-label={playing ? "Pause" : "Play"}
        className="shrink-0 text-foreground/70 transition hover:text-foreground"
      >
        {playing ? (
          <Pause className="h-6 w-6 fill-current" />
        ) : (
          <Play className="h-6 w-6 fill-current" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <Slider
          value={[Math.min(pos, dur || pos)]}
          min={0}
          max={dur > 0 ? dur : 1}
          step={0.1}
          onValueChange={(v) => {
            const next = Array.isArray(v) ? v[0] : v;
            if (audioRef.current && typeof next === "number") {
              audioRef.current.currentTime = next;
              setPos(next);
            }
          }}
        />
        <div className="mt-1 flex items-center justify-between">
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {fmt(pos)}
            {dur > 0 ? ` / ${fmt(dur)}` : ""}
          </span>
          <button
            onClick={cycleRate}
            aria-label="Playback speed"
            className="rounded-full bg-black/5 px-1.5 py-px text-[10px] font-semibold text-muted-foreground transition hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
          >
            {RATES[rateIdx]}×
          </button>
        </div>
      </div>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPos(0);
        }}
        onTimeUpdate={(e) => setPos((e.target as HTMLAudioElement).currentTime)}
        onLoadedMetadata={onMeta}
      />
    </div>
  );
}
