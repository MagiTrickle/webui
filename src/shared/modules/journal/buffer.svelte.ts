/** A newest-first view of a bounded live history. Reading older rows freezes
 * the visible snapshot, while the latest retained history keeps advancing.
 * Releasing always uses that history, so evicted or cleared rows cannot return. */
export class JournalBuffer<T extends { id: number }> {
  entries = $state.raw<T[]>([]);
  pending = $state.raw<T[]>([]);
  #latest: T[] = [];
  #visibleThrough = 0;

  get latest() {
    return this.#latest;
  }

  update(rows: T[], capacity: number, held: boolean) {
    this.#latest = capacity > 0 ? (rows.length > capacity ? rows.slice(0, capacity) : rows) : [];
    if (!held) {
      this.release();
      return;
    }
    if (this.entries.length > capacity) this.entries = this.entries.slice(0, capacity);
    this.pending = this.#latest.filter((row) => row.id > this.#visibleThrough);
  }

  append(rows: T[], capacity: number, held: boolean) {
    this.update([...rows, ...this.#latest], capacity, held);
  }

  /** A server snapshot or lifecycle reset supersedes both visible and pending rows. */
  replace(rows: T[], capacity: number) {
    this.update(rows, capacity, false);
  }

  release() {
    this.entries = this.#latest;
    this.pending = [];
    this.#visibleThrough = this.entries[0]?.id ?? 0;
  }

  clear() {
    this.#latest = [];
    this.release();
  }
}
