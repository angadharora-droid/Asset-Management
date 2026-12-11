// A login ID is an optional short name an admin sets so a person can sign in
// without typing their email. Mirrors the server rule
// (backend/src/utils/loginId.js) so mistakes show before saving.
const LOGIN_ID_RE = /^[a-z][a-z0-9._-]{2,29}$/;

// Saved trimmed and in small letters, so "Rakesh.K" becomes "rakesh.k".
export function normalizeLoginId(value) {
  return String(value ?? '').trim().toLowerCase();
}

// Returns an error message, or '' when the (normalized) value is empty or valid.
export function loginIdError(loginId) {
  if (!loginId || LOGIN_ID_RE.test(loginId)) return '';
  return 'Login ID: 3 to 30 letters, numbers, dots, dashes or underscores, starting with a letter (for example rakesh.k).';
}
