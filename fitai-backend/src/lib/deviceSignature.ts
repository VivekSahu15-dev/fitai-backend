import { createPublicKey, verify } from 'node:crypto';

// Public keys are sent as base64-encoded DER (SPKI). Works for RSA and EC keys.
export function isValidPublicKey(publicKeyBase64: string): boolean {
  try {
    createPublicKey({ key: Buffer.from(publicKeyBase64, 'base64'), format: 'der', type: 'spki' });
    return true;
  } catch {
    return false;
  }
}

// Checks that `signatureBase64` is a SHA-256 signature of `payload` made by the device's private key.
export function verifyDeviceSignature(publicKeyBase64: string, payload: string, signatureBase64: string): boolean {
  try {
    const key = createPublicKey({ key: Buffer.from(publicKeyBase64, 'base64'), format: 'der', type: 'spki' });
    return verify('sha256', Buffer.from(payload), key, Buffer.from(signatureBase64, 'base64'));
  } catch {
    return false;
  }
}