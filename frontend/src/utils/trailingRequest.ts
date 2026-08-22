/** Coalesce triggers received during an async request into one trailing rerun. */
export class TrailingRequest {
  private running = false;
  private dirty = false;
  private disposed = false;

  constructor(private readonly task: () => Promise<unknown>) {}

  async trigger(): Promise<void> {
    if (this.disposed) return;
    if (this.running) {
      this.dirty = true;
      return;
    }

    this.running = true;
    try {
      do {
        this.dirty = false;
        await this.task();
      } while (this.dirty && !this.disposed);
    } finally {
      this.running = false;
      this.dirty = false;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.dirty = false;
  }
}
