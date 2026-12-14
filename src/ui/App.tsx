import { useEffect, useState } from 'react';
import type { Manifest, MorningSnapshot, RoleId } from './types';
import { DemoLauncher } from './DemoLauncher';
import { Dashboard } from './Dashboard';
import { ThemeToggle } from './ThemeToggle';
import { applyTheme, readStoredTheme, toggleTheme, type ThemeId } from './theme';

const ROLE_LABELS: Record<RoleId, string> = {
  ops: 'Oriient Ops',
  mobile: 'Oriient Mobile',
  hollis_hq: 'Hollis HQ',
  kaasberg_hq: 'Kaasberg HQ',
};

function customerScopeSlug(customer: string): string {
  return customer
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function isInternalRole(role: RoleId | null): role is 'ops' | 'mobile' {
  return role === 'ops' || role === 'mobile';
}

export function App() {
  const [theme, setTheme] = useState<ThemeId>(() => readStoredTheme());
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [role, setRole] = useState<RoleId | null>(null);
  const [morning, setMorning] = useState<string | null>(null);
  const [customerFilter, setCustomerFilter] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MorningSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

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
    if (!isInternalRole(role)) {
      setCustomerFilter(null);
    }
  }, [role]);

  useEffect(() => {
    if (!role || !morning) {
      setSnapshot(null);
      return;
    }
    let cancelled = false;
    const requestRole = role;
    const requestMorning = morning;
    const requestCustomer = customerFilter;
    // Clear previous identity content immediately so no cross-customer bleed while loading.
    setSnapshot(null);
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const scoped =
          isInternalRole(requestRole) && requestCustomer
            ? `${requestRole}__${customerScopeSlug(requestCustomer)}`
            : requestRole;
        const res = await fetch(`/generated/mornings/${requestMorning}/${scoped}.json`);
        if (!res.ok) throw new Error(`No snapshot for ${requestMorning} / ${scoped}`);
        const data = (await res.json()) as MorningSnapshot;
        if (cancelled) return;
        const roleOk = data.role === requestRole;
        const morningOk = data.morning === requestMorning;
        const scopeOk =
          requestCustomer === null || requestCustomer === undefined
            ? data.customerScope === null ||
              (requestRole === 'hollis_hq' && data.customerScope === 'Hollis Market') ||
              (requestRole === 'kaasberg_hq' && data.customerScope === 'Kaasberg')
            : data.customerScope === requestCustomer;
        if (!roleOk || !morningOk || !scopeOk) {
          // Stale or mismatched payload — keep loading until a matching response arrives.
          return;
        }
        setSnapshot(data);
        setError(null);
        setLoading(false);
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
  }, [role, morning, customerFilter]);

  function onThemeToggle() {
    setTheme((t) => toggleTheme(t));
  }

  function onRoleSelect(next: RoleId) {
    setSnapshot(null);
    setLoading(true);
    setRole(next);
    if (next !== 'ops' && next !== 'mobile') {
      setCustomerFilter(null);
    }
  }

  if (error && !manifest) {
    return (
      <div className="app-shell">
        <ThemeToggle theme={theme} onToggle={onThemeToggle} className="theme-toggle-float" />
        <p>{error}</p>
      </div>
    );
  }

  if (!role) {
    return (
      <div className="app-shell">
        <ThemeToggle theme={theme} onToggle={onThemeToggle} className="theme-toggle-float" />
        <header className="hero">
          <p className="freshness">Evaluator preview · not authorization</p>
          <h1 className="brand">Oriient Good Morning</h1>
          <p className="briefing">
            Choose a demo identity to open a role-scoped briefing. Ops and Mobile see all
            customers and can narrow to one chain; HQ sees one chain only.
          </p>
        </header>
        <DemoLauncher onSelect={setRole} />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <ThemeToggle theme={theme} onToggle={onThemeToggle} className="theme-toggle-float" />
      <div className="demo-bar">
        <h1 className="demo-bar__brand">Good Morning</h1>
        <div className="demo-bar__right">
          <div className="demo-bar__choices">
            {(Object.keys(ROLE_LABELS) as RoleId[]).map((id) => (
              <button
                key={id}
                type="button"
                className={`chip ${role === id ? 'is-active' : ''}`}
                onClick={() => onRoleSelect(id)}
              >
                {ROLE_LABELS[id]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && <p className="freshness">Loading briefing…</p>}
      {error && <p className="freshness">{error}</p>}
      {!loading && snapshot && manifest && morning && (
        <Dashboard
          key={`${role}-${morning}-${customerFilter ?? 'all'}`}
          snapshot={snapshot}
          mornings={manifest.mornings}
          defaultMorning={manifest.defaultMorning}
          morning={morning}
          onMorningChange={setMorning}
          identityLabel={ROLE_LABELS[role]}
          customers={manifest.customers ?? []}
          customerFilter={customerFilter}
          onCustomerFilterChange={setCustomerFilter}
        />
      )}
    </div>
  );
}
