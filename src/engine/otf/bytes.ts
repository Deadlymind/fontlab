// A growing row of bytes, most significant first, as font files want them.
export class Bytes {
  private data = new Uint8Array(1024);
  length = 0;

  private room(more: number): void {
    if (this.length + more <= this.data.length) return;
    const bigger = new Uint8Array(Math.max(this.data.length * 2, this.length + more));
    bigger.set(this.data.subarray(0, this.length));
    this.data = bigger;
  }
  u8(...values: number[]): this {
    this.room(values.length);
    for (const value of values) this.data[this.length++] = value;
    return this;
  }
  /** Signed or not: the lowest 16 bits. */
  u16(...values: number[]): this {
    this.room(values.length * 2);
    for (const value of values) {
      this.data[this.length++] = value >> 8;
      this.data[this.length++] = value;
    }
    return this;
  }
  u32(...values: number[]): this {
    this.room(values.length * 4);
    for (const value of values) {
      this.data[this.length++] = value >>> 24;
      this.data[this.length++] = value >>> 16;
      this.data[this.length++] = value >>> 8;
      this.data[this.length++] = value;
    }
    return this;
  }
  text(value: string): this {
    return this.u8(...Array.from(value, (character) => character.charCodeAt(0) & 255));
  }
  add(bytes: Uint8Array): this {
    this.room(bytes.length);
    this.data.set(bytes, this.length);
    this.length += bytes.length;
    return this;
  }
  /** Fills up with zeros to a multiple of `size`. */
  pad(size = 4): this {
    while (this.length % size) this.u8(0);
    return this;
  }
  /** Puts a value where there was a placeholder. */
  put16(at: number, value: number): void {
    this.data[at] = value >> 8;
    this.data[at + 1] = value;
  }
  put32(at: number, value: number): void {
    this.put16(at, value >>> 16);
    this.put16(at + 2, value);
  }
  done(): Uint8Array<ArrayBuffer> {
    return this.data.slice(0, this.length);
  }
}
