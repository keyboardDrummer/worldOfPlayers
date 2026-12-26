/**
 * Checks the cobbler economy of the start zone (see balanceGuide.md): three cobblers in good spots pay their builders back before
 * lightning burns them down, a fourth does not. Plays games with 3 and with 4 cobblers, JOBS at a time.
 * Usage: npm run tune:cobblers [-- seeds, comma separated]
 */
import { spawn } from 'node:child_process';

const COST = 400; // SHACK_COST
const JOBS = Number(process.env.JOBS ?? 5);
const seeds = (process.argv[2] ?? '3,5,7,9,11').split(',').map(Number);
const queue = [3, 4].flatMap((n) => seeds.map((seed) => ({ n, seed })));
const results = [];

function play({ n, seed }) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, COBBLERS: String(n), SEED: String(seed) };
    const p = spawn('npx', ['vitest', 'run', 'test/cobblers.test.ts', '--reporter', 'verbose'], { env });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', reject);
    p.on('close', () => {
      const m = /RESULT (\{.*\})/.exec(out);
      if (m) resolve({ n, seed, ...JSON.parse(m[1]) });
      else reject(new Error(`no result for ${n} cobblers, seed ${seed}:\n${out}`));
    });
  });
}

await Promise.all(
  Array.from({ length: JOBS }, async () => {
    for (let job; (job = queue.shift()); ) results.push(await play(job));
  }),
);
const mean = (rs, f) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
// How long one lasts hardly depends on how many there are, and few burn down in one game: take it from all games together.
const burned = results.reduce((a, r) => a + r.burned, 0);
const life = results.reduce((a, r) => a + r.lifeMinutes * Math.max(1, r.burned), 0) / Math.max(1, burned);
console.log(`a cobbler lasts ${life.toFixed(1)} min (${burned} burned)`);
const [three, four] = [3, 4].map((n) => {
  const rs = results.filter((r) => r.n === n);
  const share = mean(rs, (r) => r.sharePerMinute);
  const profit = (share - rs[0].upkeep) * life - COST;
  console.log(`${n} cobblers: ${share.toFixed(1)} coins/min to each builder at ${mean(rs, (r) => r.price).toFixed(2)} times the usual price, ${(100 * mean(rs, (r) => r.booted)).toFixed(0)}% of the living in boots: profit after upkeep ${profit.toFixed(0)}`);
  return profit;
});
const ok = three > 0 && four < 0;
console.log(ok ? 'OK: three pay, a fourth does not' : 'NOT as intended: three should pay, a fourth should not');
process.exitCode = ok ? 0 : 1;
