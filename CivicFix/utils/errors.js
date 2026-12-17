class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.expose = true;
  }
}
const notFound = (what = 'Page') => new AppError(`${what} not found.`, 404);
const forbidden = (msg = 'You do not have permission to do that.') => new AppError(msg, 403);
const conflict = (msg) => new AppError(msg, 409);

module.exports = { AppError, notFound, forbidden, conflict };
