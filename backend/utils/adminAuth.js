import bcrypt from "bcryptjs";

let cachedPasswordHash = null;
let cachedSourceValue = null;

export function getAdminEmail() {
  const email = process.env.ADMIN_EMAIL;
  return email ? email.trim().toLowerCase() : null;
}

export function isAdminConfigured() {
  return Boolean(getAdminEmail() && (process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD));
}

async function getAdminPasswordHash() {
  if (process.env.ADMIN_PASSWORD_HASH) {
    return process.env.ADMIN_PASSWORD_HASH.trim();
  }
  if (process.env.ADMIN_PASSWORD) {
    // Hash in memory once so plaintext is never compared directly
    if (cachedSourceValue !== process.env.ADMIN_PASSWORD) {
      cachedPasswordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
      cachedSourceValue = process.env.ADMIN_PASSWORD;
    }
    return cachedPasswordHash;
  }
  return null;
}

export async function verifyAdminCredentials(email, password) {
  const adminEmail = getAdminEmail();
  const hash = await getAdminPasswordHash();
  if (!adminEmail || !hash) {
    return { configured: false, valid: false };
  }
  const emailMatches = email.trim().toLowerCase() === adminEmail;
  const passwordMatches = await bcrypt.compare(password, hash);
  return { configured: true, valid: emailMatches && passwordMatches };
}
