/** Throw for errors that retrying cannot fix (bad input, revoked access…). */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}

/**
 * Not a failure: put the job back in the queue to run again after delaySeconds
 * without using up an attempt (waiting for Meta to process a video, quota, pause).
 */
export class DeferJob extends Error {
  constructor(
    readonly delaySeconds: number,
    note: string,
  ) {
    super(note);
    this.name = "DeferJob";
  }
}
