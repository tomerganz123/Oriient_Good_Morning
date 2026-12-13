import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MORNING,
  DEMO_CUSTOMERS,
  REPLAY_MORNINGS,
  buildMorningSnapshot,
  customerScopeSlug,
  type RoleId,
} from '../src/engine/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'data');
const outDir = path.join(root, 'public', 'generated');

const roles: RoleId[] = ['ops', 'mobile', 'hollis_hq', 'kaasberg_hq'];
const internalRoles: RoleId[] = ['ops', 'mobile'];
const mornings = [...new Set([DEFAULT_MORNING, ...REPLAY_MORNINGS])].sort();
const customers = [...DEMO_CUSTOMERS];

fs.mkdirSync(outDir, { recursive: true });

const manifest = {
  defaultMorning: DEFAULT_MORNING,
  mornings,
  roles,
  customers,
  generatedAt: new Date().toISOString(),
};

let snapshotCount = 0;
for (const morning of mornings) {
  const morningDir = path.join(outDir, 'mornings', morning);
  fs.mkdirSync(morningDir, { recursive: true });
  for (const role of roles) {
    const snap = buildMorningSnapshot(dataDir, morning, role);
    fs.writeFileSync(
      path.join(morningDir, `${role}.json`),
      JSON.stringify(snap, null, 2),
      'utf8',
    );
    snapshotCount += 1;
  }
  for (const role of internalRoles) {
    for (const customer of customers) {
      const snap = buildMorningSnapshot(dataDir, morning, role, customer);
      const file = `${role}__${customerScopeSlug(customer)}.json`;
      fs.writeFileSync(
        path.join(morningDir, file),
        JSON.stringify(snap, null, 2),
        'utf8',
      );
      snapshotCount += 1;
    }
  }
}

fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(
  `Compiled ${mornings.length} mornings × ${roles.length} roles (+ customer scopes) → ${snapshotCount} snapshots → ${outDir}`,
);
