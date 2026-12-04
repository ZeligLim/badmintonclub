/**
 * The only place that writes application logs to the console.
 *
 * Vercel captures these structured records in the deployment's runtime logs.
 * Keep messages stable and put useful, non-sensitive identifiers in context so
 * related events can be found together. Never pass credentials, tokens, or
 * personal data here.
 */

type LogContext = Record<string, unknown>;
type LogLevel = "error" | "warning" | "info";

function describe(error: unknown): unknown {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }

  return error;
}

function entry(
  level: LogLevel,
  message: string,
  details?: unknown,
  context?: LogContext,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};

  if (details !== undefined) {
    if (details !== null && typeof details === "object" && !(details instanceof Error)) {
      Object.assign(fields, details as LogContext);
    } else {
      fields.error = describe(details);
    }
  }

  return {
    ...fields,
    ...context,
    timestamp: new Date().toISOString(),
    level,
    environment: process.env.NODE_ENV ?? "unknown",
    message,
  };
}

export function logError(
  message: string,
  error?: unknown,
  context?: LogContext,
): void {
  console.error(entry("error", message, error, context));
}

export function logWarning(
  message: string,
  details?: unknown,
  context?: LogContext,
): void {
  console.warn(entry("warning", message, details, context));
}

export function logInfo(message: string, context?: LogContext): void {
  console.info(entry("info", message, undefined, context));
}
