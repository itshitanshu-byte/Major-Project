export class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export function notFoundHandler(req, res, next) {
  next(new AppError(`API route not found: ${req.method} ${req.originalUrl}`, 404));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || 500;
  let message = err.isOperational ? err.message : "An internal server error occurred.";

  // Mongoose validation error
  if (err.name === "ValidationError") {
    statusCode = 400;
    const details = Object.values(err.errors || {}).map((e) => e.message);
    message = details.length > 0 ? details.join(" ") : "Validation failed.";
  }

  // Mongoose duplicate key error
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "field";
    message = `A record with this ${field} already exists.`;
  }

  // Mongoose invalid ObjectId cast error
  if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid identifier format for ${err.path || "parameter"}.`;
  }

  // Invalid JSON body
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    statusCode = 400;
    message = "Invalid JSON payload in request body.";
  }

  // CORS origin rejection
  if (err.message === "Not allowed by CORS") {
    statusCode = 403;
    message = "Origin is not allowed by CORS policy.";
  }

  if (statusCode >= 500) {
    console.error(`[ERROR] ${req.method} ${req.originalUrl} ->`, err.message);
    if (process.env.NODE_ENV !== "production" && err.stack) {
      console.error(err.stack);
    }
  }

  const response = { error: message };
  if (process.env.NODE_ENV !== "production" && statusCode >= 500 && !err.isOperational) {
    response.detail = err.message;
  }

  return res.status(statusCode).json(response);
}
