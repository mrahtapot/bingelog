export class ShowNotFoundError extends Error {
  constructor(
    public readonly identifier: number | string,
    public readonly identifierType: "id" | "tvmaze_id" = "id",
  ) {
    super(`Show with ${identifierType} ${identifier} not found`);
    this.name = "ShowNotFoundError";
  }
}

export class DatabaseError extends Error {
  constructor(
    message: string,
    public readonly operation: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "DatabaseError";
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly service: "tvmaze" | "tmdb",
    public readonly statusCode?: number,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Says which show failed to track or sync; what went wrong is its `cause`. */
export class SyncError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "SyncError";
  }
}
