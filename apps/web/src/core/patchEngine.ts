import type { DiffEntry, JsonPatchOp } from "./schema";

function decodePointer(path: string): string[] {
  if (!path.startsWith("/")) {
    throw new Error(`Invalid JSON Pointer '${path}'`);
  }
  return path
    .slice(1)
    .split("/")
    .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function resolveParent(doc: unknown, tokens: string[]): [Record<string, unknown> | unknown[], string] {
  let curr: unknown = doc;
  for (let i = 0; i < tokens.length - 1; i++) {
    /* tokens 来自 split("/")，i < length-1 保证存在 */
    const seg = tokens[i]!;
    if (Array.isArray(curr)) {
      curr = curr[Number(seg)];
    } else if (curr && typeof curr === "object") {
      curr = (curr as Record<string, unknown>)[seg];
    } else {
      throw new Error(`Cannot traverse segment '${seg}'`);
    }
  }
  if (!curr || typeof curr !== "object") {
    throw new Error("Target parent is not a container");
  }
  /* tokens 至少 1 个元素（split 的行为），末尾下标必然存在 */
  return [curr as Record<string, unknown> | unknown[], tokens[tokens.length - 1]!];
}

export function applyRfc6902Patch<T>(document: T, ops: JsonPatchOp[]): T {
  const clone = structuredClone(document);
  for (const item of ops) {
    const tokens = decodePointer(item.path);
    const [parent, key] = resolveParent(clone, tokens);

    if (item.op === "add") {
      if (Array.isArray(parent)) {
        if (key === "-") parent.push(structuredClone(item.value));
        else parent.splice(Number(key), 0, structuredClone(item.value));
      } else {
        parent[key] = structuredClone(item.value);
      }
    } else if (item.op === "replace") {
      if (Array.isArray(parent)) {
        parent[Number(key)] = structuredClone(item.value);
      } else {
        parent[key] = structuredClone(item.value);
      }
    } else if (item.op === "remove") {
      if (Array.isArray(parent)) {
        parent.splice(Number(key), 1);
      } else {
        delete parent[key];
      }
    }
  }
  return clone;
}

export function computeDiff(before: unknown, after: unknown, prefix = ""): DiffEntry[] {
  const diffs: DiffEntry[] = [];
  if (typeof before !== typeof after || Array.isArray(before) !== Array.isArray(after) || before === null || after === null) {
    if (before !== after) {
      diffs.push({ path: prefix || "/", change: "replaced", before, after });
    }
    return diffs;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    const maxLen = Math.max(before.length, after.length);
    for (let i = 0; i < maxLen; i++) {
      const p = `${prefix}/${i}`;
      if (i >= before.length) diffs.push({ path: p, change: "added", before: null, after: after[i] });
      else if (i >= after.length) diffs.push({ path: p, change: "removed", before: before[i], after: null });
      else if (JSON.stringify(before[i]) !== JSON.stringify(after[i])) {
        diffs.push(...computeDiff(before[i], after[i], p));
      }
    }
    return diffs;
  }

  if (typeof before === "object" && typeof after === "object") {
    const bObj = before as Record<string, unknown>;
    const aObj = after as Record<string, unknown>;
    const keys = Array.from(new Set([...Object.keys(bObj), ...Object.keys(aObj)])).sort();
    for (const k of keys) {
      const esc = k.replace(/~/g, "~0").replace(/\//g, "~1");
      const p = `${prefix}/${esc}`;
      if (!(k in bObj)) diffs.push({ path: p, change: "added", before: null, after: aObj[k] });
      else if (!(k in aObj)) diffs.push({ path: p, change: "removed", before: bObj[k], after: null });
      else if (JSON.stringify(bObj[k]) !== JSON.stringify(aObj[k])) {
        diffs.push(...computeDiff(bObj[k], aObj[k], p));
      }
    }
    return diffs;
  }

  if (before !== after) {
    diffs.push({ path: prefix || "/", change: "replaced", before, after });
  }
  return diffs;
}
