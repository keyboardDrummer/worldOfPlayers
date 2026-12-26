/**
 * How many villages the start zone has, and how they compete (see balanceGuide.md), over many games.
 * Usage: npm run tune:villages [-- seeds, comma separated]   (JOBS=8: games at a time; VILLAGES=off: bots build where they
 * happen to be; ROADS=off: they lay no roads)
 */
import { spawn } from 'node:child_process';

const seeds = (process.argv[2] ?? '1,2,3,4,5,6,7,8').split(',').map(Number);
const queue = [...seeds];
const rs = [];

function play(seed) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, VILLAGES: process.env.VILLAGES ?? 'on', SEED: String(seed) };
    const p = spawn('npx', ['vitest', 'run', 'test/villageEconomy.test.ts', '--reporter', 'verbose'], { env });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', () => {
      const m = /RESULT (\{.*\})/.exec(out);
      if (m) resolve(JSON.parse(m[1]));
      else reject(new Error(`no result for seed ${seed}:\n${out}`));
    });
  });
}

await Promise.all(
  Array.from({ length: Number(process.env.JOBS ?? 8) }, async () => {
    for (let seed; (seed = queue.shift()) !== undefined; ) rs.push(await play(seed));
  }),
);
const sum = (k) => rs.reduce((a, r) => a + (r[k] ?? 0), 0);
const mean = (k) => sum(k) / rs.length;
const minutes = sum('minutes');
const pct = (x) => `${Math.round(100 * x)}%`;
console.log(`${rs.length} games: ${mean('villages').toFixed(1)} villages (none ${pct(mean('has0'))}, 1 ${pct(mean('has1'))}, 2 ${pct(mean('has2'))}, 3 ${pct(mean('has3'))}, 4 or more ${pct(mean('has4'))} of the time), run by ${mean('owners').toFixed(1)} owners, ${(sum('gap') / Math.max(1, sum('gaps'))).toFixed(0)} m to the next`);
console.log(`  two or more: ${pct(1 - mean('has0') - mean('has1'))} of the time; per game ${rs.map((r) => pct(1 - (r.has0 ?? 0) - (r.has1 ?? 0))).join(' ')}`);
console.log(`  three or more: ${pct(mean('has3') + mean('has4'))} of the time, the closest two of them ${(sum('closest') / Math.max(1, sum('closests'))).toFixed(0)} m apart; per game ${rs.map((r) => pct((r.has3 ?? 0) + (r.has4 ?? 0))).join(' ')}`);
console.log(`  ${mean('shops').toFixed(1)} shops, ${mean('lone').toFixed(1)} of them alone; the best selling village of a game sold ${pct(mean('top'))} of what villages sold`);
console.log(`  ${mean('roads').toFixed(1)} roads, ${mean('waypoints').toFixed(1)} waypoints, ${mean('onRoad').toFixed(2)} players on one; ${pct(mean('booted'))} in bought boots; ${(sum('income') / minutes / 40).toFixed(0)} coins a minute each from games`);
console.log(`  ${mean('towns').toFixed(1)} town squares; ${pct(sum('named') / Math.max(1e-9, sum('villages')))} of the villages have one`);
console.log(`  roads: ${pct(sum('roadTowns') / Math.max(1e-9, sum('villages')))} of the villages have one leading to them; ${pct(sum('tripsToRoad') / Math.max(1, sum('trips')))} of ${(sum('trips') / minutes).toFixed(1)} trips to a shop a minute go to a place with a road, ${pct(sum('tripsByRoad') / Math.max(1, sum('trips')))} along one (saving ${(sum('saved') / Math.max(1, sum('tripsByRoad'))).toFixed(0)} m), and ${pct(sum('drawn') / Math.max(1, sum('tripsByRoad')))} of those to a shop they would not have picked without it; on a road at a time: ${mean('shoppersOnRoad').toFixed(2)} shoppers, ${mean('othersOnRoad').toFixed(2)} others`);
for (const kind of ['boots', 'fun', 'melee', 'ranged']) {
  const stood = sum(`stood ${kind}`) / 60;
  const life = stood / Math.max(1, sum(`lost ${kind}`));
  const earns = sum(`earned ${kind}`) / stood;
  console.log(`  ${kind}: ${(stood / minutes).toFixed(1)} standing, price ${(sum(`price ${kind}`) / 60 / stood).toFixed(2)}, ${(sum(`sales ${kind}`) / minutes).toFixed(0)} spent a minute, each lasts ${life.toFixed(1)} min and earns ${earns.toFixed(0)} a minute: profit after upkeep ${((earns - rs[0].upkeep) * life - rs[0].cost).toFixed(0)}`);
}
if (sum('sided'))
  console.log(`  packs: ${mean('pack packs').toFixed(1)} a game, of ${(sum('pack members') / Math.max(1, sum('pack packs'))).toFixed(1)} devils, ${pct(sum('pack big') / Math.max(1, sum('pack packs')))} of 3 or more; ${pct(sum('pack arrived') / Math.max(1, sum('pack raids')))} of the ${mean('pack raids').toFixed(1)} with somewhere to go got there; ${mean('packed').toFixed(1)} devils and ${mean('defending').toFixed(1)} defenders at a time; ${(sum('devilKills') / minutes).toFixed(1)} of ${(sum('kill') / minutes).toFixed(1)} kills a minute are by devils, ${(sum('villageKills') / minutes).toFixed(1)} of someone of another village; ${mean('ghosts').toFixed(0)} are ghosts; ${(sum('shackDown') / minutes).toFixed(2)} buildings lost a minute, ${(sum('devilWrecks') / minutes).toFixed(2)} to devils; ${mean('sided').toFixed(0)} of 40 belong to a village, the biggest has ${(sum('big') / Math.max(1, sum('sides'))).toFixed(0)} and the next ${(sum('second') / Math.max(1, sum('sides'))).toFixed(0)}`);
console.log(`  lightning: ${(sum('lightning') / minutes).toFixed(1)} bolts and ${(sum('struck') / minutes).toFixed(2)} deaths a minute, ${(sum('glass') / minutes).toFixed(2)} pieces of glass picked up; ${(sum('kite') / minutes).toFixed(2)} kites go up a minute`);
for (const kind of ['light', 'big'])
  console.log(`  ${kind} storms: burn ${(sum(`burned ${kind}`) / minutes).toFixed(2)} shops a minute, are pulled ${pct(mean(`pulled ${kind}`))} of the time by ${(sum(`crew ${kind}`) / Math.max(1, sum(`crews ${kind}`))).toFixed(1)}, and have kites that do not move them ${pct(mean(`stuck ${kind}`))}`);
console.log(`  upkeep: ${(sum('shopsOut') / minutes).toFixed(3)} shops and ${(sum('waypointsOut') / minutes).toFixed(2)} waypoints fall apart a minute`);
