import { useState } from 'react';
import { createPortal } from 'react-dom';
import api, { errMsg } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from './Toast';
import { useNavigate } from 'react-router-dom';

const REASONS = [['spam', 'Spam'], ['harassment', 'Harassment'], ['inappropriate', 'Inappropriate content'], ['copyright', 'Copyright'], ['misinformation', 'Misinformation'], ['other', 'Other']];

/** <ReportButton type="comic" id={comic.id} className={...}>Report</ReportButton> */
export default function ReportButton({ type, id, className, children = 'Report' }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('inappropriate');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post('/reports', { target_type: type, target_id: id, reason, details });
      toast.success(r.data.message); setOpen(false); setDetails('');
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  };

  return (
    <>
      <button className={className} onClick={() => (user ? setOpen(true) : navigate('/login'))}>{children}</button>
      {open && createPortal(
        <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(4px)', display: 'grid', placeItems: 'center', zIndex: 1000, padding: 16 }}>
          <form onClick={e => e.stopPropagation()} onSubmit={submit} className="card" style={{ width: '100%', maxWidth: 420, padding: 22, background: 'var(--bg-elevated)', borderRadius: 'var(--radius-lg)' }}>
            <h3 style={{ font: '700 18px var(--font-display)', marginBottom: 14 }}>Report this {type}</h3>
            <div className="form-group"><label>Reason</label>
              <select value={reason} onChange={e => setReason(e.target.value)}>{REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div className="form-group"><label>Details (optional)</label>
              <textarea rows={4} maxLength={1000} value={details} onChange={e => setDetails(e.target.value)} placeholder="Tell moderators what's wrong" /></div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn accent" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
            </div>
          </form>
        </div>, document.body)}
    </>
  );
}
