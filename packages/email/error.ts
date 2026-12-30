/**
 * An email that wasn't sent, and why. The message is for Sean: it can quote
 * an address, so logs carry only the code.
 */
export class EmailError extends Error {
  override name = "EmailError";
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
