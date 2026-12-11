import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { signToken } from '../utils/jwt.js';
import { verifySsoToken } from '../lib/ssoClient.js';
import { credentialError } from '../utils/credential.js';
import { normalizeLoginId, loginIdError, isLoginIdTaken, LOGIN_ID_TAKEN } from '../utils/loginId.js';

// Per-account lockout after repeated wrong PINs/passwords. Kept on the user
// record (not in memory) so it holds across instances and restarts.
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

// A valid bcrypt hash to compare against when an email isn't found, so a failed
// login takes the same time whether or not the account exists (no timing enum).
const DUMMY_HASH = bcrypt.hashSync('unused-placeholder-password', 12);

// POST /api/auth/login — sign in with an email or a login ID. Login IDs never
// contain '@', so the identifier's shape picks the lookup.
export async function login(req, res) {
  const identifier = String(req.body.identifier || req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  if (!identifier || !password) {
    return res.status(400).json({ message: 'Email and PIN or password are required.' });
  }
  const user = await User.findOne(identifier.includes('@') ? { email: identifier } : { loginId: identifier });
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    const retryAfterSeconds = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
    res.set('Retry-After', String(retryAfterSeconds));
    return res.status(423).json({
      message: `Too many attempts. Try again in ${Math.ceil(retryAfterSeconds / 60)} minute(s).`,
      retryAfterSeconds,
    });
  }
  const ok = user ? await user.verifyPassword(password) : await bcrypt.compare(password, DUMMY_HASH);
  if (user && !ok) {
    user.failedAttempts = (user.failedAttempts || 0) + 1;
    if (user.failedAttempts >= MAX_ATTEMPTS) {
      user.failedAttempts = 0;
      user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
    }
    await user.save();
  }
  // Uniform response whether the user is missing or the PIN/password is wrong.
  if (!user || !ok) {
    return res.status(401).json({ message: 'Invalid email or PIN/password.' });
  }
  if (user.failedAttempts || user.lockedUntil) {
    user.failedAttempts = 0;
    user.lockedUntil = null;
    await user.save();
  }
  if (!user.active) {
    return res.status(403).json({ message: 'This account has been disabled.' });
  }
  res.json({ token: signToken(user), user: user.toSafe() });
}

// POST /api/auth/sso — central sign-on from the CPG portal. The browser brings a
// hand-off token; the auth service tells us which local account it is linked to
// (by Mongo _id) and that account is signed in exactly like a password login.
// Always 401 while AUTH_SERVICE_URL is not configured; the password login is untouched.
export async function ssoLogin(req, res) {
  const verified = await verifySsoToken(String(req.body.token || ''));
  if (!verified) {
    return res.status(401).json({ message: 'SSO sign-in failed.' });
  }
  const id = String(verified.localUserId || '');
  const user = mongoose.isValidObjectId(id) ? await User.findById(id) : null;
  if (!user || !user.active) {
    return res.status(404).json({ message: 'No account linked.' });
  }
  res.json({ token: signToken(user), user: user.toSafe() });
}

// GET /api/auth/me
export async function me(req, res) {
  res.json({ user: req.user.toSafe() });
}

// GET /api/auth/users  (admin)
export async function listUsers(req, res) {
  const users = await User.find().sort({ createdAt: 1 });
  res.json(users.map((u) => u.toSafe()));
}

// POST /api/auth/users  (admin)
export async function createUser(req, res) {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  const role = req.body.role === 'admin' ? 'admin' : 'member';
  const loginId = normalizeLoginId(req.body.loginId);

  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Name, email and PIN or password are required.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: 'Please enter a valid email address.' });
  }
  const credError = credentialError(password);
  if (credError) {
    return res.status(400).json({ message: credError });
  }
  const idError = loginIdError(loginId);
  if (idError) {
    return res.status(400).json({ message: idError });
  }
  if (await User.findOne({ email })) {
    return res.status(409).json({ message: 'A user with this email already exists.' });
  }
  if (loginId && (await User.exists({ loginId }))) {
    return res.status(409).json({ message: LOGIN_ID_TAKEN });
  }

  const passwordHash = await User.hashPassword(password);
  let user;
  try {
    user = await User.create({ name, email, passwordHash, role, ...(loginId ? { loginId } : {}) });
  } catch (err) {
    if (isLoginIdTaken(err)) return res.status(409).json({ message: LOGIN_ID_TAKEN });
    throw err;
  }
  res.status(201).json(user.toSafe());
}

// PATCH /api/auth/users/:id  (admin)
export async function updateUser(req, res) {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found.' });

  const body = req.body || {};
  const isSelf = String(user._id) === String(req.user._id);

  // Guard against an admin locking themselves out.
  if (isSelf && body.active === false) {
    return res.status(400).json({ message: "You can't disable your own account." });
  }
  if (isSelf && body.role && body.role !== 'admin') {
    return res.status(400).json({ message: "You can't remove your own admin role." });
  }

  // Keep at least one active admin in the system.
  const willDemote = body.role !== undefined && body.role !== 'admin' && user.role === 'admin';
  const willDisable = body.active === false && user.active && user.role === 'admin';
  if (willDemote || willDisable) {
    const activeAdmins = await User.countDocuments({ role: 'admin', active: true });
    if (activeAdmins <= 1) {
      return res.status(400).json({ message: 'At least one active admin must remain.' });
    }
  }

  if (body.name !== undefined) user.name = String(body.name).trim() || user.name;
  if (body.role !== undefined) user.role = body.role === 'admin' ? 'admin' : 'member';
  if (body.active !== undefined) user.active = !!body.active;
  // Login ID: set, change, or clear (an empty value removes it).
  if (body.loginId !== undefined) {
    const loginId = normalizeLoginId(body.loginId);
    const idError = loginIdError(loginId);
    if (idError) {
      return res.status(400).json({ message: idError });
    }
    if (loginId && (await User.exists({ loginId, _id: { $ne: user._id } }))) {
      return res.status(409).json({ message: LOGIN_ID_TAKEN });
    }
    user.loginId = loginId || undefined;
  }
  if (body.password) {
    const credError = credentialError(body.password);
    if (credError) {
      return res.status(400).json({ message: credError });
    }
    user.passwordHash = await User.hashPassword(String(body.password));
    // A reset by an admin also lifts any wrong-try lock.
    user.failedAttempts = 0;
    user.lockedUntil = null;
  }

  try {
    await user.save();
  } catch (err) {
    if (isLoginIdTaken(err)) return res.status(409).json({ message: LOGIN_ID_TAKEN });
    throw err;
  }

  // Re-check after the write to close the read-modify-write race window: if a
  // concurrent change left zero active admins, revert this one.
  if (willDemote || willDisable) {
    const remaining = await User.countDocuments({ role: 'admin', active: true });
    if (remaining < 1) {
      user.role = 'admin';
      user.active = true;
      await user.save();
      return res.status(409).json({ message: 'At least one active admin must remain.' });
    }
  }

  res.json(user.toSafe());
}

// Create a first admin on startup if the database has no users yet.
// If ADMIN_PASSWORD isn't provided, a strong random one is generated and printed
// once — there is no well-known default password.
export async function ensureAdminUser() {
  const count = await User.countDocuments();
  if (count > 0) return;

  const name = process.env.ADMIN_NAME || 'Administrator';
  const email = (process.env.ADMIN_EMAIL || 'admin@centrepoint.local').toLowerCase();
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
  const passwordHash = await User.hashPassword(password);
  await User.create({ name, email, passwordHash, role: 'admin' });

  if (generated) {
    console.log(
      `\n🔑 First admin created: ${email}\n   Temporary password (shown once): ${password}\n   Log in and change it immediately.\n`
    );
  } else {
    console.log(`👤 First admin created: ${email} (using ADMIN_PASSWORD from env).`);
  }
}
