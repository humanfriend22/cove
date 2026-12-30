// Whether something sent to core is still on its way, and why it failed
export class Task {
  isBusy = $state(false);
  error = $state<string>();

  async run(work: () => Promise<unknown>) {
    this.isBusy = true;
    this.error = undefined;
    try {
      await work();
    } catch (reason) {
      this.error = (reason as Error).message;
    }
    this.isBusy = false;
  }
}
