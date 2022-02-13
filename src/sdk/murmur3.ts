export function murmurhash3_x86_32(input: string, seed = 0): number {
  let h1 = seed >>> 0;
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  const len = input.length;
  const roundedEnd = len & ~0x3;

  for (let i = 0; i < roundedEnd; i += 4) {
    let k1 =
      (input.charCodeAt(i) & 0xff) |
      ((input.charCodeAt(i + 1) & 0xff) << 8) |
      ((input.charCodeAt(i + 2) & 0xff) << 16) |
      ((input.charCodeAt(i + 3) & 0xff) << 24);

    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);

    h1 ^= k1;
    h1 = (h1 << 13) | (h1 >>> 19);
    h1 = (Math.imul(h1, 5) + 0xe6546b64) | 0;
  }

  let k1 = 0;
  switch (len & 0x3) {
    case 3:
      k1 ^= (input.charCodeAt(roundedEnd + 2) & 0xff) << 16;
    case 2:
      k1 ^= (input.charCodeAt(roundedEnd + 1) & 0xff) << 8;
    case 1:
      k1 ^= input.charCodeAt(roundedEnd) & 0xff;
      k1 = Math.imul(k1, c1);
      k1 = (k1 << 15) | (k1 >>> 17);
      k1 = Math.imul(k1, c2);
      h1 ^= k1;
  }

  h1 ^= len;
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;

  return h1 >>> 0;
}

export function computeBucket(flagKey: string, salt: string, subjectKey: string): number {
  // Map 32-bit unsigned hash into 0..9999 basis points for 0.01% granularity
  const hash = murmurhash3_x86_32(`${flagKey}:${salt}:${subjectKey}`);
  return hash % 10000;
}

export function selectWeightedVariant(
  bucket: number,
  variants: { key: string; weightBps: number }[]
): string | null {
  if (variants.length === 0) {
    return null;
  }
  const totalWeight = variants.reduce((acc, item) => acc + Math.max(0, item.weightBps), 0);
  if (totalWeight <= 0) {
    return variants[0].key;
  }
  const normalizedBucket = totalWeight === 10000 ? bucket : Math.floor((bucket * totalWeight) / 10000);
  let cumulative = 0;
  for (const variant of variants) {
    const weight = Math.max(0, variant.weightBps);
    cumulative += weight;
    if (normalizedBucket < cumulative) {
      return variant.key;
    }
  }
  return variants[variants.length - 1].key;
}
