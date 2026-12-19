export function canonicalizeValue(val: unknown): string {
  if (val === null || val === undefined) return 'null';
  if (typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) {
    return `[${val.map((v) => canonicalizeValue(v)).join(',')}]`;
  }
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined && k !== 'blob')
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeValue(obj[k])}`).join(',')}}`;
}

export function stableRecordHash(value: unknown): string {
  const json = canonicalizeValue(value);
  let hash1 = 0x811c9dc5;
  let hash2 = 0x9e3779b9;
  for (let i = 0; i < json.length; i++) {
    const ch = json.charCodeAt(i);
    hash1 ^= ch;
    hash1 = Math.imul(hash1, 0x01000193);
    hash2 ^= ch + (i & 255);
    hash2 = Math.imul(hash2, 0x85ebca6b);
  }
  return `${(hash1 >>> 0).toString(16)}_${(hash2 >>> 0).toString(16)}`;
}

/**
 * Pure 3-way merge helper exported for unit testing and sync resolution.
 * Automatically merges independent field changes when local and remote touched disjoint fields.
 */
export function attemptThreeWayMerge<T extends Record<string, any>>(
  base: T | undefined,
  local: T,
  remote: T
): { merged: T; conflictingFields: string[] } {
  const baseObj = base || ({} as Record<string, any>);
  const allKeys = new Set([
    ...Object.keys(baseObj),
    ...Object.keys(local || {}),
    ...Object.keys(remote || {}),
  ]);

  const merged: Record<string, any> = { ...remote };
  const conflictingFields: string[] = [];

  for (const key of allKeys) {
    if (key === 'updatedAt') continue;
    const baseVal = baseObj[key];
    const localVal = local?.[key];
    const remoteVal = remote?.[key];

    const localStr = canonicalizeValue(localVal);
    const remoteStr = canonicalizeValue(remoteVal);
    const baseStr = canonicalizeValue(baseVal);

    if (localStr === remoteStr) {
      merged[key] = localVal;
      continue;
    }

    const localChanged = localStr !== baseStr;
    const remoteChanged = remoteStr !== baseStr;

    if (localChanged && !remoteChanged) {
      merged[key] = localVal;
    } else if (!localChanged && remoteChanged) {
      merged[key] = remoteVal;
    } else if (localChanged && remoteChanged) {
      conflictingFields.push(key);
    }
  }

  merged.updatedAt = new Date().toISOString();
  return { merged: merged as T, conflictingFields };
}
