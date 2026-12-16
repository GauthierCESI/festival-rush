import type { ErrorRequestHandler } from 'express';
import { AppError, type ErrorBody } from '../domain/errors.js';

interface BodyParserError {
  type: string;
  status: number;
}

/** Erreurs levées par `express.json()` (JSON malformé, charset non supporté, corps trop gros…). */
function isBodyParserError(error: unknown): error is BodyParserError {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as Partial<BodyParserError>;
  return (
    typeof candidate.type === 'string' &&
    typeof candidate.status === 'number' &&
    candidate.status >= 400 &&
    candidate.status < 500
  );
}

const INTERNAL_ERROR_BODY: ErrorBody = {
  error: { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue.' },
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(error.statusCode).json(error.toBody());
    return;
  }
  if (isBodyParserError(error)) {
    const message =
      error.type === 'entity.parse.failed'
        ? 'Corps de requête JSON invalide.'
        : 'Corps de requête invalide.';
    res.status(400).json({ error: { code: 'INVALID_INPUT', message } } satisfies ErrorBody);
    return;
  }
  if (process.env.NODE_ENV !== 'test') {
    console.error(error);
  }
  res.status(500).json(INTERNAL_ERROR_BODY);
};
