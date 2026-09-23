const enc = new TextEncoder();
const dec = new TextDecoder();
export const to64 = (a: Uint8Array) => {
  let s = "";
  for (const n of a) s += String.fromCharCode(n);
  return btoa(s);
};
export const from64 = (s: string) =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const randomSecret = () =>
  to64(crypto.getRandomValues(new Uint8Array(24)));
export type Sealed = {
  salt: string;
  iv: string;
  data: string;
  iterations: number;
};
async function derive(password: string, salt: Uint8Array, iterations: number) {
  if (iterations < 100000 || iterations > 1000000)
    throw Error("不支持的加密参数");
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(value: unknown, password: string): Promise<Sealed> {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12)),
    iterations = 310000;
  const key = await derive(password, salt, iterations);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(JSON.stringify(value)),
  );
  return {
    salt: to64(salt),
    iv: to64(iv),
    data: to64(new Uint8Array(data)),
    iterations,
  };
}
export async function unseal<T>(value: Sealed, password: string): Promise<T> {
  try {
    const key = await derive(password, from64(value.salt), value.iterations);
    const bytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: from64(value.iv) },
      key,
      from64(value.data),
    );
    return JSON.parse(dec.decode(bytes));
  } catch {
    throw Error("密码错误或文件已损坏，无法解锁");
  }
}
export async function createKeys() {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"],
  );
  return {
    publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey),
    privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
}
export type ReturnEnvelope = {
  format: "talent-return";
  schemaVersion: 1;
  wrappedKey: string;
  iv: string;
  data: string;
};
export async function encryptReturn(
  value: unknown,
  publicKey: JsonWebKey,
): Promise<ReturnEnvelope> {
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
  const pub = await crypto.subtle.importKey(
    "jwk",
    publicKey,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  const wrapped = await crypto.subtle.encrypt(
    "RSA-OAEP",
    pub,
    await crypto.subtle.exportKey("raw", key),
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(JSON.stringify(value)),
  );
  return {
    format: "talent-return",
    schemaVersion: 1,
    wrappedKey: to64(new Uint8Array(wrapped)),
    iv: to64(iv),
    data: to64(new Uint8Array(data)),
  };
}
export async function decryptReturn<T>(
  v: ReturnEnvelope,
  privateKey: JsonWebKey,
): Promise<T> {
  if (v.format !== "talent-return" || v.schemaVersion !== 1)
    throw Error("不是有效的回收文件");
  try {
    const priv = await crypto.subtle.importKey(
      "jwk",
      privateKey,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"],
    );
    const raw = await crypto.subtle.decrypt(
      "RSA-OAEP",
      priv,
      from64(v.wrappedKey),
    );
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
      "decrypt",
    ]);
    return JSON.parse(
      dec.decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: from64(v.iv) },
          key,
          from64(v.data),
        ),
      ),
    );
  } catch {
    throw Error("回收文件损坏，或不属于此项目");
  }
}
export async function sign(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    from64(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return to64(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(value))),
  );
}
export async function verify(value: string, signature: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    from64(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    from64(signature),
    enc.encode(value),
  );
}
