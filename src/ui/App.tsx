import { useEffect, useState } from 'react';
import type { Manifest, MorningSnapshot, RoleId } from './types';
import { DemoLauncher } from './DemoLauncher';
import { Dashboard } from './Dashboard';

const ROLE_LABELS: Record<RoleId, string> = {
  ops: 'Oriient Ops',
  mobile: 'Oriient Mobile',
  hollis_hq: 'Hollis HQ',
  kaasberg_hq: 'Kaasberg HQ',
};

export function App() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [role, setRole] = useState<RoleId | null>(null);
  const [morning, setMorning] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MorningSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/generated/manifest.json');
        if (!res.ok) throw new Error('Generated data missing. Run npm run compile.');
        const data = (await res.json()) as Manifest;
        if (!cancelled) {
          setManifest(data);
          setMorning(data.defaultMorning);
          setLoading(false);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!role || !morning) {
      setSnapshot(null);
      return;
    }
    let cancelled = false;
    // Clear previous identity content immediately so no cross-customer bleed while loading.
    setSnapshot(null);
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(`/generated/mornings/${morning}/${role}.json`);
        if (!res.ok) throw new Error(`No snapshot for ${morning} / ${role}`);
        const data = (await res.json()) as MorningSnapshot;
        if (!cancelled) {
          setSnapshot(data);
          setError(null);
          setLoading(false);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load snapshot');
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [role, morning]);

  if (error && !manifest) {
    return (
      <div className="app-shell">
        <p>{error}</p>
      </div>
    );
  }

  if (!role) {
    return (
      <div className="app-shell">
        <header className="hero">
          <p className="freshness">Evaluator preview · not authorization</p>
          <h1 className="brand">Oriient Good Morning</h1>
          <p className="briefing">
            Choose a demo identity to open a role-scoped briefing. Ops and Mobile see all
            customers; HQ sees one chain only.
          </p>
        </header>
        <DemoLauncher onSelect={setRole} />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className="demo-bar">
        <span className="demo-bar__label">Tomer Ganz Assignment</span>
        <div className="demo-bar__choices">
          {(Object.keys(ROLE_LABELS) as RoleId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`chip ${role === id ? 'is-active' : ''}`}
              onClick={() => setRole(id)}
            >
              {ROLE_LABELS[id]}
            </button>
          ))}
        </div>
      </div>

      {loading && <p className="freshness">Loading briefing…</p>}
      {error && <p className="freshness">{error}</p>}
      {snapshot && manifest && morning && (
        <Dashboard
          key={`${role}-${morning}`}
          snapshot={snapshot}
          mornings={manifest.mornings}
          defaultMorning={manifest.defaultMorning}
          morning={morning}
          onMorningChange={setMorning}
          identityLabel={ROLE_LABELS[role]}
        />
      )}
    </div>
  );
}
