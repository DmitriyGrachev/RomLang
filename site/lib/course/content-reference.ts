export const contentReferenceError = (_id: string, message: string, _kind?: 'constraint'): Error => new Error(message);

export class ContentDependentError extends Error {
  readonly id: string;

  constructor(id: string, validationError: Error) {
    super(validationError.message, { cause: validationError });
    this.name = 'ContentDependentError';
    this.id = id;
  }
}
