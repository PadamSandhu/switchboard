import { DiffEntry } from "../shared/types";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stableEquals(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (typeof left !== typeof right || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) {
      return false;
    }
    for (let i = 0; i < left.length; i += 1) {
      if (!stableEquals(left[i], right[i])) {
        return false;
      }
    }
    return true;
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    if (!stableEquals(leftKeys, rightKeys)) {
      return false;
    }
    for (const key of leftKeys) {
      if (!stableEquals(left[key], right[key])) {
        return false;
      }
    }
    return true;
  }
  return false;
}

export function computeJsonDiff(
  before: unknown,
  after: unknown,
  prefix = ""
): DiffEntry[] {
  if (stableEquals(before, after)) {
    return [];
  }

  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = Array.from(
      new Set([...Object.keys(before), ...Object.keys(after)])
    ).sort();
    const diffs: DiffEntry[] = [];
    for (const key of keys) {
      const nextPath = prefix ? `${prefix}.${key}` : key;
      const nested = computeJsonDiff(before[key], after[key], nextPath);
      diffs.push(...nested);
    }
    return diffs;
  }

  return [
    {
      path: prefix || "$",
      before: before === undefined ? null : before,
      after: after === undefined ? null : after
    }
  ];
}
