export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  unauthorized: (message = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', message),
  pollNotFound: () => new AppError(404, 'POLL_NOT_FOUND', 'Poll not found'),
  pollClosed: () => new AppError(409, 'POLL_CLOSED', 'This poll is closed. Voting is no longer accepted.'),
  alreadyVoted: () => new AppError(409, 'ALREADY_VOTED', 'You have already voted in this poll.'),
  invalidOption: () => new AppError(400, 'INVALID_OPTION', 'The selected option does not belong to this poll.'),
  userNotFound: () => new AppError(401, 'UNAUTHORIZED', 'Authenticated user no longer exists'),
  badRequest: (code: string, message: string, details?: unknown) => new AppError(400, code, message, details),
  forbidden: (message = 'Forbidden') => new AppError(403, 'FORBIDDEN', message),
  notFound: (code: string, message: string) => new AppError(404, code, message),
  conflict: (code: string, message: string) => new AppError(409, code, message),
  tooManyRequests: (message = 'Too many requests. Please try again later.') =>
    new AppError(429, 'TOO_MANY_REQUESTS', message),
};
