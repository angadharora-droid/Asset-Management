// A sign-in credential is either a 6-digit PIN or a password. Both are stored
// the same way (bcrypt hash in passwordHash); only the rules for setting one differ.
export const MIN_PASSWORD = 8;

const PIN_RE = /^\d{6}$/;

export function isPin(value) {
  return PIN_RE.test(String(value || ''));
}

// Same digit repeated (111111) or a straight run up or down (123456, 654321).
function isWeakPin(pin) {
  const d = pin.split('').map(Number);
  const steps = d.slice(1).map((n, i) => n - d[i]);
  return steps.every((s) => s === 0) || steps.every((s) => s === 1) || steps.every((s) => s === -1);
}

// Returns an error message, or '' when the value can be set as a PIN or password.
export function credentialError(value) {
  const v = String(value || '');
  if (isPin(v)) {
    return isWeakPin(v)
      ? 'That PIN is too easy to guess — avoid the same digit repeated or a run like 123456.'
      : '';
  }
  if (v.length < MIN_PASSWORD) {
    return `Use a 6-digit PIN, or a password of at least ${MIN_PASSWORD} characters.`;
  }
  return '';
}
