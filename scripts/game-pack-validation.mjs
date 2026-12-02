// Validation policy is separate from gameplay data: an exception is not verification.
export const KNOWN_REPEATS = {
  platinum: [{
    kind: 'boss', id: 'b6', positions: [77, 80],
    reason: 'Unverified duplicate tracked in https://github.com/RileighLuvsCatz/Nuzzy/issues/15',
  }],
};

export function validateGamePacks(registry, knownRepeats = {}) {
  const errors = [];
  const warnings = [];
  const missingCatchPools = [];
  const uncapturableAreas = [];
  for (const [gameId, pack] of Object.entries(registry)) {
    const ids = { route: new Set(), boss: new Set() };
    for (const [kind, records] of [['route', pack.routes], ['boss', pack.bosses]]) {
      for (const [index, record] of records.entries()) {
        if (typeof record.id !== 'string' || !record.id.trim()) {
          errors.push(`${gameId}: ${kind} definition ${index + 1} has an empty ID`);
        } else if (ids[kind].has(record.id)) {
          errors.push(`${gameId}: duplicate ${kind} ID ${record.id}`);
        } else {
          ids[kind].add(record.id);
        }
      }
    }
    for (const route of pack.routes) {
      const reason = route.uncapturableReason?.trim();
      if (reason && route.catchPool?.length) {
        errors.push(`${gameId}: route ${route.id} has both a catch pool and an uncapturable reason`);
      } else if (!route.catchPool?.length) {
        (reason ? uncapturableAreas : missingCatchPools).push({ gameId, routeId: route.id, ...(reason ? { reason } : {}) });
      }
    }
    const occurrences = new Map();
    for (const [index, segment] of pack.progression.entries()) {
      const { kind } = segment;
      if (kind !== 'route' && kind !== 'boss') {
        errors.push(`${gameId}: progression position ${index + 1} has unknown kind ${kind}`);
        continue;
      }
      const id = kind === 'route' ? segment.routeId : segment.bossId;
      if (!ids[kind].has(id)) {
        errors.push(`${gameId}: progression position ${index + 1} references missing ${kind} ${id}`);
      }
      const key = `${kind}:${id}`;
      const positions = occurrences.get(key) ?? [];
      positions.push(index + 1);
      occurrences.set(key, positions);
    }
    const exceptions = knownRepeats[gameId] ?? [];
    const used = new Set();
    for (const [key, positions] of occurrences) {
      if (positions.length < 2) continue;
      const exception = exceptions.find((entry) =>
        `${entry.kind}:${entry.id}` === key && entry.reason?.trim() &&
        entry.positions.length === positions.length && entry.positions.every((position, i) => position === positions[i]));
      const message = `${gameId}: repeated ${key} at progression positions ${positions.join(', ')}`;
      if (exception) {
        used.add(exception);
        warnings.push(`${message} — ${exception.reason}`);
      } else {
        errors.push(message);
      }
    }
    for (const exception of exceptions) {
      if (!used.has(exception)) errors.push(`${gameId}: stale repeat exception for ${exception.kind}:${exception.id}; review or remove it`);
    }
  }
  for (const gameId of Object.keys(knownRepeats)) {
    if (!(gameId in registry)) errors.push(`${gameId}: repeat policy refers to an unregistered pack`);
  }
  return { errors, warnings, missingCatchPools, uncapturableAreas };
}
