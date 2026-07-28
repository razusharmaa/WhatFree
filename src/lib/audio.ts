"use client";

// Voice-note transcoding. Browsers record fragmented MP4/WebM which WhatsApp's
// media processor rejects ("uploaded as audio/mp4 but processed as
// application/octet-stream"). So we decode the recording with the Web Audio
// API and re-encode it as a plain MP3 — a format Meta accepts from every
// browser. Runs fully client-side; a few seconds of speech encodes in ~100ms.

/** Mixdown all channels of an AudioBuffer to one mono Float32 track. */
function toMono(buf: AudioBuffer): Float32Array {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < ch.length; i++) out[i] += ch[i] / buf.numberOfChannels;
  }
  return out;
}

/** Convert any recorded audio blob to a mono 96kbps MP3 file. Throws on failure. */
export async function blobToMp3(blob: Blob, filename = "voice-note.mp3"): Promise<File> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");

  // Decode whatever the browser recorded (it can always decode its own output).
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close();
  }

  // Float32 [-1,1] → Int16 PCM.
  const mono = toMono(decoded);
  const pcm = new Int16Array(mono.length);
  for (let i = 0; i < mono.length; i++) {
    const s = Math.max(-1, Math.min(1, mono[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  const encoder = new Mp3Encoder(1, decoded.sampleRate, 96);
  const parts: Uint8Array[] = [];
  const CHUNK = 1152; // MP3 frame size
  for (let i = 0; i < pcm.length; i += CHUNK) {
    const frame = encoder.encodeBuffer(pcm.subarray(i, i + CHUNK));
    if (frame.length > 0) parts.push(new Uint8Array(frame));
  }
  const tail = encoder.flush();
  if (tail.length > 0) parts.push(new Uint8Array(tail));

  return new File(parts as BlobPart[], filename, { type: "audio/mpeg" });
}
