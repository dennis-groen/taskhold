import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import { env } from "../env.ts";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = "v1";

export function encryption(key: Buffer) {
  if (key.length !== 32) throw new Error("An encryption key must be 32 bytes");
  const keyId = createHash("sha256").update(key).digest("hex").slice(0, 8);

  function seal(plaintext: string, context: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const payload = Buffer.concat([iv, ciphertext, cipher.getAuthTag()]);
    return [VERSION, keyId, payload.toString("base64url")].join(".");
  }

  function unseal(sealed: string, context: string): string {
    const [version, sealedWith, encoded = ""] = sealed.split(".");
    if (version !== VERSION) throw new Error(`Can't open a sealed value of version ${version}`);
    if (sealedWith !== keyId) {
      throw new Error("This value was sealed with another key than DATA_ENCRYPTION_KEY");
    }
    const payload = Buffer.from(encoded, "base64url");
    const iv = payload.subarray(0, IV_BYTES);
    const tag = payload.subarray(payload.length - TAG_BYTES);
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(tag);
    const ciphertext = payload.subarray(IV_BYTES, payload.length - TAG_BYTES);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  }

  function sealBytes(plaintext: Uint8Array, context: string): Buffer {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([BYTES_VERSION, keyIdBytes, iv, ciphertext, cipher.getAuthTag()]);
  }

  function unsealBytes(sealed: Uint8Array, context: string): Buffer<ArrayBuffer> {
    const payload = Buffer.from(sealed);
    if (payload[0] !== BYTES_VERSION[0]) {
      throw new Error(`Can't open sealed bytes of version ${payload[0]}`);
    }
    if (!payload.subarray(1, 1 + KEY_ID_BYTES).equals(keyIdBytes)) {
      throw new Error("These bytes were sealed with another key than DATA_ENCRYPTION_KEY");
    }
    const start = 1 + KEY_ID_BYTES;
    const iv = payload.subarray(start, start + IV_BYTES);
    const tag = payload.subarray(payload.length - TAG_BYTES);
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(tag);
    const ciphertext = payload.subarray(start + IV_BYTES, payload.length - TAG_BYTES);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  const keyIdBytes = Buffer.from(keyId, "hex");
  return { seal, unseal, sealBytes, unsealBytes };
}

const BYTES_VERSION = Buffer.from([1]);
const KEY_ID_BYTES = 4;

export const { seal, unseal, sealBytes, unsealBytes } = encryption(env.DATA_ENCRYPTION_KEY);
