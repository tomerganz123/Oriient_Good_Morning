import { useEffect, useRef, useState } from 'react';
import type { IssueRecord, SummaryDraft } from './types';

export function HandoffModal({
  issue,
  draft,
  onClose,
}: {
  issue: IssueRecord;
  draft: SummaryDraft;
  onClose: () => void;
}) {
  const [text, setText] = useState(
    `${draft.headline}\n\n${draft.body}\n\nCaveat: ${draft.caveat}\n\nOwner: ${issue.owner}\nPath: ${
      draft.path === 'ai_assisted' ? 'AI-assisted draft' : 'Standard summary'
    }`,
  );
  const [toast, setToast] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setToast('Copied to clipboard');
    } catch {
      areaRef.current?.select();
      setToast('Clipboard unavailable — text selected for manual copy');
    }
    window.setTimeout(() => setToast(null), 2500);
  }

  return (
    <>
      <div className="panel-backdrop" onClick={onClose} aria-hidden />
      <aside className="panel" role="dialog" aria-modal="true" aria-labelledby="handoff-title">
        <div className="panel__header">
          <h2 id="handoff-title">Copy handoff</h2>
          <button ref={closeRef} type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="freshness">
          Edit before sharing. This does not create a ticket.
          {draft.unusualLabel ? ` · Change looks ${draft.unusualLabel}` : ''}
        </p>
        <textarea
          ref={areaRef}
          className="handoff-box"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Handoff draft"
        />
        <div className="issue-actions">
          <button type="button" className="btn btn-primary" onClick={copy}>
            Copy
          </button>
        </div>
      </aside>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
