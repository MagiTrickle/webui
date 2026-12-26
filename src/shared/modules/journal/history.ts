/** Retain the backend's current history, independent of the frozen UI view.
 * New rows evict all IDs below retained_from immediately, including during
 * a burst before the next animation frame. Only published snapshots are copied. */
export class JournalHistory<T extends { id: number }> {
  #ring: (T | undefined)[] = [];
  #capacity = 0;
  #count = 0;
  #next = 0;
  #newest = 0;
  #snapshot?: T[];

  get capacity() {
    return this.#capacity;
  }

  get count() {
    return this.#count;
  }

  get rows() {
    return (this.#snapshot ??= Array.from(
      { length: this.#count },
      (_, i) => this.#ring[(this.#next + this.#capacity - 1 - i) % this.#capacity]!,
    ));
  }

  clear(capacity = this.#capacity) {
    this.#capacity = capacity;
    this.#ring = [];
    this.#count = this.#next = 0;
    this.#snapshot = undefined;
  }

  /** A new snapshot can start a new sequence. Clearing alone retains the cursor. */
  replace(rows: T[], capacity: number) {
    this.clear(capacity);
    this.#newest = 0;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].id <= this.#newest) throw new Error("Unordered DNS snapshot");
      this.#append(rows[i]);
    }
  }

  ingest(row: T, retained: number): boolean {
    if (!Number.isSafeInteger(row.id) || row.id < 1 || !this.#capacity)
      throw new Error("Invalid DNS query event");
    if (!Number.isSafeInteger(retained) || retained < 1 || retained > row.id)
      throw new Error("Invalid DNS retention boundary");
    if (row.id <= this.#newest) return false;
    if (this.#count && row.id !== this.#newest + 1) throw new Error("Gap in DNS stream");
    while (this.#count) {
      const oldest = (this.#next + this.#capacity - this.#count) % this.#capacity;
      if (this.#ring[oldest]!.id >= retained) break;
      this.#ring[oldest] = undefined;
      this.#count--;
    }
    this.#append(row);
    return true;
  }

  #append(row: T) {
    this.#ring[this.#next] = row;
    this.#next = (this.#next + 1) % this.#capacity;
    this.#count = Math.min(this.#count + 1, this.#capacity);
    this.#newest = row.id;
    this.#snapshot = undefined;
  }
}
