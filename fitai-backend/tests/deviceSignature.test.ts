import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isValidPublicKey, verifyDeviceSignature } from '../src/lib/deviceSignature';

const nonce = 'q7Zk3pXn0m4d9sT1wV8yB2cE5hJ6aL-_';

function makeDevice(type: 'rsa' | 'ec') {
  const { publicKey, privateKey } =
    type === 'rsa'
      ? generateKeyPairSync('rsa', { modulusLength: 2048 })
      : generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    sign: (payload: string) => sign('sha256', Buffer.from(payload), privateKey).toString('base64'),
  };
}

describe.each(['rsa', 'ec'] as const)('device signature (%s)', (type) => {
  it('accepts a valid signature', () => {
    const device = makeDevice(type);
    expect(isValidPublicKey(device.publicKey)).toBe(true);
    expect(verifyDeviceSignature(device.publicKey, nonce, device.sign(nonce))).toBe(true);
  });

  it('rejects a signature for a different payload', () => {
    const device = makeDevice(type);
    expect(verifyDeviceSignature(device.publicKey, nonce, device.sign('another-nonce'))).toBe(false);
  });

  it('rejects a signature from a different device', () => {
    const device = makeDevice(type);
    const attacker = makeDevice(type);
    expect(verifyDeviceSignature(device.publicKey, nonce, attacker.sign(nonce))).toBe(false);
  });
});

describe('public key validation', () => {
  it('rejects garbage', () => {
    expect(isValidPublicKey('not-a-key')).toBe(false);
    expect(verifyDeviceSignature('not-a-key', nonce, 'abcd')).toBe(false);
  });
});