/** Yield between bounded pieces of immutable JSON work. MessageChannel avoids
 * the nested setTimeout clamp in browsers, including Safari. */
export class CooperativeBudget {
  private deadline: number;
  private operations = 0;
  private channel: MessageChannel | undefined;
  constructor(
    private readonly milliseconds = 4,
    private readonly signal?: AbortSignal,
  ) {
    this.deadline = performance.now() + milliseconds;
    if (typeof MessageChannel !== "undefined") this.channel = new MessageChannel();
  }
  checkpoint(forceCheck = false): Promise<void> | undefined {
    if (this.signal?.aborted) throw new DOMException("Preparation cancelled", "AbortError");
    if ((!forceCheck && ++this.operations % 64) || performance.now() < this.deadline) return;
    return new Promise<void>((resolve) => {
      const resume = () => {
        this.deadline = performance.now() + this.milliseconds;
        resolve();
      };
      if (this.channel) {
        this.channel.port1.onmessage = resume;
        this.channel.port2.postMessage(null);
      } else setTimeout(resume, 0);
    });
  }
  close() {
    this.channel?.port1.close();
    this.channel?.port2.close();
  }
}
