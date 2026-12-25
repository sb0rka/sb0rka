export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

export function isAccessLossError(error: unknown): boolean {
  return error instanceof ApiError && [401, 403, 404].includes(error.status)
}
