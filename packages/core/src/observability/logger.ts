import pino from "pino";

/** Structured JSON logs. Paths that commonly hold secrets or contact data are redacted before write. */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: {
    paths: [
      "email",
      "phone",
      "name",
      "company",
      "*.email",
      "*.phone",
      "*.name",
      "*.company",
      "password",
      "*.password",
      "authorization",
      "*.authorization",
      "headers.authorization",
      "req.headers.authorization",
    ],
    censor: "[REDACTED]",
  },
});
