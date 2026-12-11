// A login ID is an optional short name an admin sets so a person can sign in
// without typing their email. It never contains '@' and starts with a letter,
// so the login box can tell it apart from an email (or a phone number).
export const LOGIN_ID_TAKEN = 'That login ID is already taken.';

const LOGIN_ID_RE = /^[a-z][a-z0-9._-]{2,29}$/;

// Stored trimmed and in small letters, so "Rakesh.K" is saved as "rakesh.k".
export function normalizeLoginId(value) {
  return String(value ?? '').trim().toLowerCase();
}

// Returns an error message, or '' when the (normalized) value is empty or valid.
export function loginIdError(loginId) {
  if (!loginId || LOGIN_ID_RE.test(loginId)) return '';
  return 'Login ID: 3 to 30 letters, numbers, dots, dashes or underscores, starting with a letter (for example rakesh.k).';
}

// True when a save failed on the unique login ID index (two admins racing).
export function isLoginIdTaken(err) {
  return err?.code === 11000 && (err.keyPattern?.loginId !== undefined || /loginId/.test(String(err.message)));
}
