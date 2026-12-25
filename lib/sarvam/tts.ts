import { createHash } from "node:crypto";

export const TTS_MODEL = "bulbul:v4-flash";
export const TTS_DEFAULT_PACE = 0.85;
// The verified bulbul:v4-flash default speaker (see docs/SARVAM.md Day 1 live check).
export const TTS_DEFAULT_VOICE = "shubh_enhi_ads";
// Bulbul's documented limit is 2,500 chars; keep a safety margin per request.
export const TTS_MAX_CHARS = 2400;

export function computeTtsCacheKey(input: {
  model: string;
  voice: string;
  language: string;
  pace: number;
  text: string;
}): string {
  const payload = JSON.stringify([
    input.model,
    input.voice,
    input.language,
    input.pace,
    input.text,
  ]);
  return createHash("sha256").update(payload).digest("hex");
}

export function ttsCachePath(hash: string): string {
  return `tts/${hash}.wav`;
}

interface WavChunk {
  id: string;
  payload: Buffer;
}

function parseWavChunks(buffer: Buffer): WavChunk[] {
  if (buffer.length < 12 || buffer.toString("ascii", 0, 4) !== "RIFF") {
    throw new Error("Invalid WAV: missing RIFF header.");
  }
  if (buffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid WAV: missing WAVE marker.");
  }

  const chunks: WavChunk[] = [];
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    if (end > buffer.length) {
      throw new Error(`Invalid WAV: truncated ${id.trim()} chunk.`);
    }
    chunks.push({ id, payload: buffer.subarray(start, end) });
    offset = end + (size % 2);
  }
  return chunks;
}

function buildChunk(id: string, payload: Buffer): Buffer {
  const pad = payload.length % 2;
  const out = Buffer.alloc(8 + payload.length + pad);
  out.write(id, 0, "ascii");
  out.writeUInt32LE(payload.length, 4);
  payload.copy(out, 8);
  return out;
}

/**
 * Joins WAV buffers produced by the same TTS request settings into one playable PCM WAV.
 * Keeps the first file's fmt chunk and concatenates the data chunks.
 */
export function concatWavBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 0) {
    throw new Error("No WAV buffers to concatenate.");
  }
  if (buffers.length === 1) {
    return buffers[0]!;
  }

  const parsed = buffers.map(parseWavChunks);
  const fmt = parsed[0]!.find((chunk) => chunk.id === "fmt ");
  if (!fmt) {
    throw new Error("Invalid WAV: missing fmt chunk.");
  }

  const dataParts: Buffer[] = [];
  for (const chunks of parsed) {
    const currentFmt = chunks.find((chunk) => chunk.id === "fmt ");
    if (!currentFmt || !currentFmt.payload.equals(fmt.payload)) {
      throw new Error("Cannot concatenate WAV files with different formats.");
    }
    for (const chunk of chunks) {
      if (chunk.id === "data") {
        dataParts.push(chunk.payload);
      }
    }
  }
  if (dataParts.length === 0) {
    throw new Error("Invalid WAV: missing data chunk.");
  }

  const fmtChunk = buildChunk("fmt ", fmt.payload);
  const dataChunk = buildChunk("data", Buffer.concat(dataParts));
  const riffSize = 4 + fmtChunk.length + dataChunk.length;

  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(riffSize, 4);
  header.write("WAVE", 8, "ascii");

  return Buffer.concat([header, fmtChunk, dataChunk]);
}
