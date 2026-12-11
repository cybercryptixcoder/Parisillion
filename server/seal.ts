// Answers are encrypted into the share link with AES-GCM. The names and questions
// travel in clear (the guesser needs to see them) and are bound to the ciphertext as
// additional data, so changing them breaks the seal. Nothing is stored anywhere.

import { b64uDecode, b64uEncode, encodePublic, readPublic, ROUND_SIZE, type PublicGame } from '../src/shared/game';

const te = new TextEncoder();
const td = new TextDecoder();
const keys = new Map<string, Promise<CryptoKey>>();

function keyFor(secret: string): Promise<CryptoKey> {
  let k = keys.get(secret);
  if (!k) {
    k = crypto.subtle
      .digest('SHA-256', te.encode('parisillion/seal/v1:' + secret))
      .then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']));
    keys.set(secret, k);
  }
  return k;
}

export async function seal(secret: string, game: PublicGame, answers: string[]): Promise<string> {
  const pub = encodePublic(game);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: te.encode(pub) },
      await keyFor(secret),
      te.encode(JSON.stringify(answers)),
    ),
  );
  const blob = new Uint8Array(iv.length + ct.length);
  blob.set(iv);
  blob.set(ct, iv.length);
  return pub + '.' + b64uEncode(blob);
}

export async function unseal(secret: string, token: string): Promise<{ game: PublicGame; answers: string[] } | null> {
  const game = readPublic(token);
  if (!game) return null;
  const [pub, sealed] = token.split('.');
  try {
    const blob = b64uDecode(sealed);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: blob.slice(0, 12), additionalData: te.encode(pub) },
      await keyFor(secret),
      blob.slice(12),
    );
    const answers = JSON.parse(td.decode(plain));
    if (!Array.isArray(answers) || answers.length !== ROUND_SIZE) return null;
    return { game, answers: answers.map(String) };
  } catch {
    return null;
  }
}
