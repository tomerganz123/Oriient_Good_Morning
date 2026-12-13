import type { RoleId } from './types';

const CHOICES: Array<{ id: RoleId; title: string; blurb: string }> = [
  {
    id: 'ops',
    title: 'Oriient Ops',
    blurb: 'All customers · which store needs a check?',
  },
  {
    id: 'mobile',
    title: 'Oriient Mobile',
    blurb: 'All customers · which integration needs investigation?',
  },
  {
    id: 'hollis_hq',
    title: 'Hollis HQ',
    blurb: 'Hollis Market only · customer-safe service view',
  },
  {
    id: 'kaasberg_hq',
    title: 'Kaasberg HQ',
    blurb: 'Kaasberg only · customer-safe service view',
  },
];

export function DemoLauncher({ onSelect }: { onSelect: (role: RoleId) => void }) {
  return (
    <div className="kpi-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
      {CHOICES.map((c) => (
        <button
          key={c.id}
          type="button"
          className="issue-card"
          style={{ textAlign: 'left', color: 'inherit' }}
          onClick={() => onSelect(c.id)}
        >
          <h3>{c.title}</h3>
          <p>{c.blurb}</p>
        </button>
      ))}
    </div>
  );
}
