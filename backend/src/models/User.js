import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    // Optional sign-in name set by an admin (e.g. "rakesh.k"). Left unset, never '' or null.
    loginId: { type: String, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
    active: { type: Boolean, default: true },
    // Wrong-try lockout: 5 wrong PINs/passwords lock sign-in for 5 minutes.
    failedAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true }
);

// Unique only among accounts that have a login ID (works on MongoDB and DocumentDB).
userSchema.index({ loginId: 1 }, { unique: true, partialFilterExpression: { loginId: { $gt: '' } } });

userSchema.methods.verifyPassword = function (password) {
  return bcrypt.compare(password, this.passwordHash);
};

// Shape returned to clients — never exposes the password hash.
userSchema.methods.toSafe = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    loginId: this.loginId || '',
    role: this.role,
    active: this.active,
    createdAt: this.createdAt,
  };
};

userSchema.statics.hashPassword = (password) => bcrypt.hash(password, 12);

export default mongoose.model('User', userSchema);
