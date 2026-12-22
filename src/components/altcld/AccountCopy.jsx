import React, { useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cld } from '@/lib/cloudinaryApi';

export default function AccountCopy({ source, assets, profiles, close }) {
  const targets = profiles.filter(p => !p.is_disabled && p.cloud_name !== source.cloud_name);
  const [destinationId, choose] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState({});
  const pending = assets.filter(a => !results[a.asset_id] || results[a.asset_id].error);
  const entries = Object.values(results);
  const copied = entries.filter(r => r.status === 'Copied').length;
  const skipped = entries.filter(r => r.status === 'Skipped').length;

  async function run() {
    setBusy(true);
    const queue = [...pending];
    async function worker() {
      while (queue.length) {
        const asset = queue.shift();
        let result;
        try {
          const response = await cld('copyToAccount', source.id, { destinationId, assetId: asset.asset_id });
          result = { status: response.skipped ? 'Skipped' : 'Copied' };
        } catch (error) {
          result = { status: 'Failed', error: error.message };
        }
        setResults(prev => ({ ...prev, [asset.asset_id]: result }));
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    setBusy(false);
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent className="bg-background text-foreground border-line">
      <DialogTitle>Copy to account</DialogTitle>
      <DialogDescription className="text-muted-foreground">
        {assets.length} {assets.length === 1 ? 'asset' : 'assets'} from {source.cloud_name}. Public files keep their public IDs. Existing IDs are skipped. Separate folder placement, tags and metadata aren’t copied.
      </DialogDescription>
      <select aria-label="Destination account" className="w-full rounded-lg bg-sunken border border-line-strong p-2 text-sm" value={destinationId} disabled={busy || !!entries.length} onChange={e => choose(e.target.value)}>
        <option value="">{targets.length ? 'Choose destination' : 'Enable or add another account first'}</option>
        {targets.map(p => <option key={p.id} value={p.id}>{p.label} · {p.cloud_name}</option>)}
      </select>
      <div className="max-h-[35vh] overflow-auto text-sm divide-y divide-line">
        {assets.map(a => {
          const r = results[a.asset_id];
          return <div key={a.asset_id} className="py-2 break-all">
            <span className="float-right ml-2 text-muted-foreground">{r?.status}</span>{a.public_id}
            {r?.error && <p className="text-danger text-xs">{r.error}</p>}
          </div>;
        })}
      </div>
      <p role="status" className="text-xs text-muted-foreground">{copied} copied · {skipped} skipped · {entries.length - copied - skipped} failed</p>
      {pending.length ? <Button disabled={busy || !destinationId} onClick={run}>{busy ? 'Copying…' : entries.length ? 'Retry failed' : 'Copy files'}</Button> : <Button onClick={close}>Done</Button>}
    </DialogContent>
  </Dialog>;
}
