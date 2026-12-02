import { register } from 'tsx/esm/api';
import { KNOWN_REPEATS, validateGamePacks } from './game-pack-validation.mjs';

register({ tsconfig: new URL('../tsconfig.app.json', import.meta.url).pathname });
const { GAME_REGISTRY } = await import('../src/data/games/index.ts');
const result = validateGamePacks(GAME_REGISTRY, KNOWN_REPEATS);
for (const error of result.errors) console.error(`ERROR ${error}`);
for (const warning of result.warnings) console.warn(`WARNING ${warning}`);
console.log(`Missing catch pools (${result.missingCatchPools.length}; data review needed, not structural errors):`);
for (const gameId of Object.keys(GAME_REGISTRY)) {
  const routes = result.missingCatchPools.filter((entry) => entry.gameId === gameId);
  if (routes.length) console.log(`  ${gameId}: ${routes.map((entry) => entry.routeId).join(', ')}`);
}
console.log(`Explicitly uncapturable areas (${result.uncapturableAreas.length}):`);
for (const { gameId, routeId, reason } of result.uncapturableAreas) console.log(`  ${gameId}: ${routeId} — ${reason}`);
console.log(`Validated ${Object.keys(GAME_REGISTRY).length} registered packs: ${result.errors.length} error(s), ${result.warnings.length} warning(s).`);
process.exitCode = result.errors.length ? 1 : 0;
