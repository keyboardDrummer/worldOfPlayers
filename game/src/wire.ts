/**
 * Messages between browsers. Each message is turned into JSON once (also when it goes to many guests),
 * and sent over PeerJS's "raw" channel. Messages too big for one WebRTC message are sent as numbered
 * binary pieces and put back together on arrival. (PeerJS's own JSON channel refuses anything over about
 * 16 kB, and a game snapshot is bigger than that.)
 */

/** Bytes per WebRTC message: under 16 kB, which every browser pairing delivers whole. */
const MAX_FRAME = 16000;
const HEADER = 8;
const MAGIC = 0xf10e;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let nextMessageId = 1;

export type Frame = string | Uint8Array;

/** The pieces to send for one message. */
export function frames(msg: unknown): Frame[] {
  const text = JSON.stringify(msg);
  // A character takes at most 3 bytes in UTF-8.
  if (text.length * 3 <= MAX_FRAME) return [text];
  const bytes = encoder.encode(text);
  if (bytes.length <= MAX_FRAME) return [text];
  const id = nextMessageId++ & 0xffff;
  const body = MAX_FRAME - HEADER;
  const n = Math.ceil(bytes.length / body);
  const out: Frame[] = [];
  for (let i = 0; i < n; i++) {
    const part = bytes.subarray(i * body, Math.min(bytes.length, (i + 1) * body));
    const f = new Uint8Array(HEADER + part.length);
    const dv = new DataView(f.buffer);
    dv.setUint16(0, MAGIC);
    dv.setUint16(2, id);
    dv.setUint16(4, i);
    dv.setUint16(6, n);
    f.set(part, HEADER);
    out.push(f);
  }
  return out;
}

/** Total bytes of some frames, for bandwidth figures. */
export const frameBytes = (fs: Frame[]) => fs.reduce((s, f) => s + (typeof f === 'string' ? f.length : f.byteLength), 0);

/** Puts pieces back together. `push` returns the message once it is complete. */
export class Reassembler {
  private parts = new Map<number, { got: number; chunks: (Uint8Array | undefined)[] }>();

  push(data: unknown): unknown | undefined {
    if (typeof data === 'string') return parse(data);
    const bytes =
      data instanceof ArrayBuffer ? new Uint8Array(data)
      : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : null;
    if (!bytes) return undefined;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < HEADER || dv.getUint16(0) !== MAGIC) return parse(decoder.decode(bytes));
    const id = dv.getUint16(2);
    const i = dv.getUint16(4);
    const n = dv.getUint16(6);
    let m = this.parts.get(id);
    if (!m || m.chunks.length !== n) {
      m = { got: 0, chunks: new Array(n) };
      this.parts.set(id, m);
      // A message that never completes (a closed connection) is not kept for ever.
      if (this.parts.size > 8) this.parts.delete(this.parts.keys().next().value!);
    }
    if (!m.chunks[i]) {
      m.chunks[i] = bytes.slice(HEADER);
      m.got++;
    }
    if (m.got < n) return undefined;
    this.parts.delete(id);
    const all = new Uint8Array(m.chunks.reduce((s, c) => s + c!.length, 0));
    let at = 0;
    for (const c of m.chunks) {
      all.set(c!, at);
      at += c!.length;
    }
    return parse(decoder.decode(all));
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
