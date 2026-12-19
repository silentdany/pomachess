import "server-only";

// Chiffrement authentifié (AES-256-GCM) des cookies. La clé vient de SESSION_SECRET
// (32 octets en base64). Le nom du cookie sert de donnée associée : une valeur
// chiffrée pour un cookie ne peut pas être rejouée dans un autre.

let keyPromise: Promise<CryptoKey> | undefined;

function getKey(): Promise<CryptoKey> {
  keyPromise ??= (async () => {
    const secret = process.env.SESSION_SECRET;
    if (!secret) throw new Error("SESSION_SECRET manquante (voir .env.example).");
    const raw = Buffer.from(secret, "base64");
    if (raw.length !== 32) {
      throw new Error("SESSION_SECRET doit faire 32 octets encodés en base64.");
    }
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  })();
  return keyPromise;
}

export async function seal(value: unknown, purpose: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(purpose) },
    await getKey(),
    data,
  );
  return Buffer.concat([iv, new Uint8Array(encrypted)]).toString("base64url");
}

/** Renvoie null si la valeur est absente, altérée ou chiffrée pour un autre usage. */
export async function unseal(sealed: string | undefined, purpose: string): Promise<unknown> {
  if (!sealed) return null;
  try {
    const bytes = Buffer.from(sealed, "base64url");
    const decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes.subarray(0, 12),
        additionalData: new TextEncoder().encode(purpose),
      },
      await getKey(),
      bytes.subarray(12),
    );
    return JSON.parse(new TextDecoder().decode(decrypted));
  } catch {
    return null;
  }
}

export function randomToken(bytes = 32): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
}

export async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Buffer.from(digest).toString("base64url");
}
