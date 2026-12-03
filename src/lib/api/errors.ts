import type { LibraryError } from './library';

/** Exhaustive over `LibraryError`: the compiler flags a new backend code missing here. */
const KNOWN_ERRORS: Record<LibraryError, true> = {
  no_default_vault: true,
  not_found: true,
  permission_denied: true,
  invalid_path: true,
  unsupported_format: true,
  too_large: true,
  invalid_text: true,
  title_too_long: true,
  invalid_pdf: true,
  invalid_document: true,
  invalid_url: true,
  fetch: true,
  no_text: true,
  no_transcript: true,
  invalid_note: true,
  conflicting_id: true,
  io: true,
  corrupt_index: true,
  database: true,
  invalid_query: true,
  worker: true,
  busy: true,
  unreachable: true,
  dead_link: true,
  bad_status: true,
  wrong_format: true,
  vault_changed: true,
};

/** A backend code, or `unknown` for anything else. Each maps to `library.error.<code>`. */
export type ErrorCode = LibraryError | 'unknown';

export function isLibraryError(value: unknown): value is LibraryError {
  return typeof value === 'string' && Object.hasOwn(KNOWN_ERRORS, value);
}

/** Normalises a rejected promise value (a code string from Rust) to a known code. */
export function toErrorCode(error: unknown): ErrorCode {
  return isLibraryError(error) ? error : 'unknown';
}
