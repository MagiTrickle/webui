/** Uniform rows need no per-row storage. Keep a Fenwick tree of deviations
 * once a measured row differs, or actual sizes for variable estimates. */
export class VirtualLayout {
  private readonly count: number;
  private readonly uniform: number;
  private tree?: Float64Array;

  constructor(
    sizes: readonly number[] | number,
    estimate: number | ((index: number) => number) = 40,
  ) {
    this.count = typeof sizes === "number" ? sizes : sizes.length;
    const initial = typeof sizes === "number" ? estimate : (i: number) => sizes[i];
    if (typeof initial === "number") {
      this.uniform = initial;
      return;
    }
    this.uniform = 0;
    this.tree = new Float64Array(this.count + 1);
    for (let i = 1; i <= this.count; i++) {
      this.tree[i] += initial(i - 1);
      const parent = i + (i & -i);
      if (parent <= this.count) this.tree[parent] += this.tree[i];
    }
  }

  sizeAt(index: number): number {
    if (!this.tree) return this.uniform;
    // Subtract the preceding rows in this Fenwick node instead of keeping a second array.
    const end = index + 1;
    const start = end & (end - 1);
    let size = this.tree[end];
    for (let i = index; i > start; i &= i - 1) size -= this.tree[i];
    return this.uniform + size;
  }
  offset(index: number): number {
    const end = Math.max(0, Math.min(index, this.count));
    let sum = end * this.uniform;
    if (this.tree) {
      for (let i = end; i > 0; i -= i & -i) sum += this.tree[i];
    }
    return sum;
  }
  get total(): number {
    return this.offset(this.count);
  }
  update(index: number, size: number): number {
    if (!Number.isInteger(index) || index < 0 || index >= this.count) return 0;
    const delta = size - this.sizeAt(index);
    if (!Number.isFinite(delta) || delta === 0) return 0;
    this.tree ??= new Float64Array(this.count + 1);
    for (let i = index + 1; i <= this.count; i += i & -i) this.tree[i] += delta;
    return delta;
  }
  indexAt(offset: number): number {
    const last = Math.max(0, this.count - 1);
    if (!this.tree) {
      if (offset < 0 || Number.isNaN(offset)) return 0;
      return this.uniform > 0 ? Math.min(last, Math.floor(offset / this.uniform)) : last;
    }
    let index = 0;
    let sum = 0;
    let bit = 1;
    while (bit * 2 <= this.count) bit *= 2;
    for (; bit > 0; bit >>= 1) {
      const next = index + bit;
      if (next > this.count) continue;
      const end = sum + this.tree[next] + bit * this.uniform;
      if (end <= offset) {
        sum = end;
        index = next;
      }
    }
    return Math.min(index, last);
  }
}
