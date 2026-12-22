import React, { useRef, useState, useCallback, useEffect } from 'react';
import { UploadCloud, Loader2, CheckCircle2, AlertTriangle, Link2, Check, X } from 'lucide-react';
import {
  cld, uploadToCloudinary, checkExisting, targetPublicId,
  resourceTypeFromName, uniqueName,
} from '@/lib/cloudinaryApi';
import { copyToClipboard } from '@/lib/assetUtils';
import { isExternalFileDrag } from '@/lib/assetDrag';
import ConflictDialog from './ConflictDialog';

// Renders a hidden file input + drop overlay. Reports uploads via onUploaded.
export default function UploadZone({ profile, folder, onUploaded, registerOpen, registerUpload, registerUploadUrls, registerReplace }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState([]); // {name, progress, status, error}

  // Conflict-resolution dialog state. `pending` holds the detected conflicts +
  // a resolver that the dialog calls with the user's global choice.
  const [pending, setPending] = useState(null); // { conflicts, total, resolve }

  // ---- Tray entry lifecycle ----
  // Successful entries linger long enough to grab the URL, pause their
  // auto-dismiss while hovered, and can be dismissed manually. Timers live
  // in a ref so hover/copy can cancel or re-arm them per entry.
  const dismissTimersRef = useRef(new Map());
  const cancelDismiss = useCallback((id) => {
    clearTimeout(dismissTimersRef.current.get(id));
    dismissTimersRef.current.delete(id);
  }, []);
  const removeUpload = useCallback((id) => {
    cancelDismiss(id);
    setUploads((u) => u.filter((x) => x.id !== id));
  }, [cancelDismiss]);
  const scheduleDismiss = useCallback((id, delay = 6000) => {
    cancelDismiss(id);
    dismissTimersRef.current.set(id, setTimeout(() => removeUpload(id), delay));
  }, [cancelDismiss, removeUpload]);
  useEffect(() => {
    const timers = dismissTimersRef.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  const copyUploadUrl = useCallback(async (u) => {
    const ok = await copyToClipboard(u.url);
    if (!ok) return;
    setUploads((list) => list.map((x) => (x.id === u.id ? { ...x, copied: true } : x)));
    scheduleDismiss(u.id, 2500);
  }, [scheduleDismiss]);

  // Expose the file picker to parent
  useEffect(() => {
    if (registerOpen) registerOpen(() => inputRef.current?.click());
    return () => registerOpen?.(null);
  }, [registerOpen]);

  // ---- Pre-flight conflict check ----
  // Given a list of upload jobs ({ name, publicId, resourceType, ... }), detect
  // which targets already exist and, if any do, ask the user how to proceed.
  // Returns a resolved plan: each job tagged with action 'upload' | 'skip' and a
  // possibly-rewritten finalPublicId / overwrite flag. Returns null if cancelled.
  const resolveConflicts = useCallback(async (jobs) => {
    const ids = jobs.map((j) => ({ public_id: j.publicId, resource_type: j.resourceType }));
    let existing = [];
    try {
      existing = await checkExisting(profile.id, ids);
    } catch {
      // If the existence check fails, fall back to letting Cloudinary auto-name
      // (no overwrite) so we never destroy data on an unverified check.
      return jobs.map((j) => ({ ...j, action: 'upload', overwrite: false, finalPublicId: undefined }));
    }
    const existingSet = new Set(existing.map((e) => e.public_id));
    const conflicts = jobs.filter((j) => existingSet.has(j.publicId));

    // No conflicts → upload everyone with their deterministic id, no overwrite.
    if (conflicts.length === 0) {
      return jobs.map((j) => ({ ...j, action: 'upload', overwrite: false, finalPublicId: j.publicId }));
    }

    // Precompute "keep both" names so the dialog can preview them. The taken set
    // seeds from everything that already exists so numbering never re-collides.
    const taken = new Set(existingSet);
    const conflictPreview = conflicts.map((c) => {
      const keepId = uniqueName(c.publicId, taken);
      taken.add(keepId);
      return { ...c, keepId };
    });

    // Ask the user. The dialog resolves with (choice, invalidate); choice is
    // 'replace' | 'keep' | 'skip', or null if the user cancelled the batch.
    const { choice, invalidate } = await new Promise((resolve) => {
      setPending({ conflicts: conflictPreview, total: jobs.length, resolve: (c, inv) => resolve({ choice: c, invalidate: inv }) });
    });
    setPending(null);
    if (!choice) return null; // cancelled — abort the whole batch

    const keepMap = new Map(conflictPreview.map((c) => [c.publicId, c.keepId]));
    return jobs.map((j) => {
      if (!existingSet.has(j.publicId)) {
        return { ...j, action: 'upload', overwrite: false, finalPublicId: j.publicId };
      }
      if (choice === 'replace') return { ...j, action: 'upload', overwrite: true, invalidate, finalPublicId: j.publicId };
      if (choice === 'keep') return { ...j, action: 'upload', overwrite: false, finalPublicId: keepMap.get(j.publicId) };
      return { ...j, action: 'skip' }; // skip
    });
  }, [profile]);

  const handleFiles = useCallback(async (files, targetFolder) => {
    if (!profile) return;
    const dest = targetFolder !== undefined ? targetFolder : folder;
    const arr = Array.from(files);

    // Build jobs with deterministic target public_ids, then resolve conflicts.
    const jobs = arr.map((file) => ({
      file,
      name: file.name,
      publicId: targetPublicId(dest, file.name, profile.folder_mode),
      resourceType: resourceTypeFromName(file.name),
    }));
    const plan = await resolveConflicts(jobs);
    if (!plan) return; // cancelled

    for (const job of plan) {
      if (job.action === 'skip') continue;
      const entry = { id: `${job.name}-${Date.now()}-${Math.random()}`, name: job.name, progress: 0, status: 'uploading' };
      setUploads((u) => [...u, entry]);
      try {
        const signData = await cld('signUpload', profile.id, {
          folder: profile.folder_mode === 'dynamic' ? dest : undefined,
          public_id: job.finalPublicId,
          overwrite: job.overwrite,
          invalidate: job.overwrite ? job.invalidate : undefined,
          unique_filename: false,
          use_filename: false,
        });
        const result = await uploadToCloudinary({
          file: job.file,
          signData,
          resourceType: 'auto',
          onProgress: (p) => setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, progress: p } : x)),
        });
        setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, status: 'ready', progress: 100, url: result.secure_url } : x));
        onUploaded?.(result);
        scheduleDismiss(entry.id);
      } catch (e) {
        setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, status: 'failed', error: e.message } : x));
      }
    }
  }, [profile, folder, onUploaded, resolveConflicts, scheduleDismiss]);

  // Upload one or many remote URLs — Cloudinary fetches each server-side.
  const handleUrls = useCallback(async (urls, targetFolder) => {
    if (!profile) return;
    const dest = targetFolder !== undefined ? targetFolder : folder;

    const jobs = urls.map((url) => {
      const name = url.split('/').pop()?.split('?')[0] || url;
      return {
        url,
        name,
        publicId: targetPublicId(dest, name, profile.folder_mode),
        resourceType: resourceTypeFromName(name),
      };
    });
    const plan = await resolveConflicts(jobs);
    if (!plan) return; // cancelled

    for (const job of plan) {
      if (job.action === 'skip') continue;
      const entry = { id: `${job.url}-${Date.now()}-${Math.random()}`, name: job.name, progress: 0, status: 'uploading' };
      setUploads((u) => [...u, entry]);
      try {
        const result = await cld('uploadUrl', profile.id, {
          url: job.url,
          folder: profile.folder_mode === 'dynamic' ? dest : undefined,
          public_id: job.finalPublicId,
          overwrite: job.overwrite,
          invalidate: job.overwrite ? job.invalidate : undefined,
        });
        setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, status: 'ready', progress: 100, url: result.secure_url } : x));
        onUploaded?.(result);
        scheduleDismiss(entry.id);
      } catch (e) {
        setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, status: 'failed', error: e.message } : x));
      }
    }
  }, [profile, folder, onUploaded, resolveConflicts, scheduleDismiss]);

  // Explicit single-asset replace: overwrite an existing asset's content in
  // place. The target public_id (and resource_type) come from the asset
  // being replaced, not from the new file's name — no conflict resolution
  // needed since the target is already known.
  const handleReplace = useCallback(async (asset, file) => {
    if (!profile || !asset || !file) return;
    const entry = { id: `replace-${asset.public_id}-${Date.now()}`, name: file.name, progress: 0, status: 'uploading' };
    setUploads((u) => [...u, entry]);
    try {
      const signData = await cld('signUpload', profile.id, {
        folder: profile.folder_mode === 'dynamic' ? asset.asset_folder : undefined,
        public_id: asset.public_id,
        overwrite: true,
        invalidate: true,
        unique_filename: false,
        use_filename: false,
      });
      const result = await uploadToCloudinary({
        file,
        signData,
        resourceType: asset.resource_type || 'image',
        onProgress: (p) => setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, progress: p } : x)),
      });
      setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, status: 'ready', progress: 100, url: result.secure_url } : x));
      onUploaded?.(result);
      scheduleDismiss(entry.id);
    } catch (e) {
      setUploads((u) => u.map((x) => x.id === entry.id ? { ...x, status: 'failed', error: e.message } : x));
    }
  }, [profile, onUploaded, scheduleDismiss]);

  // Expose folder-targeted upload to parent (e.g. drop onto a sidebar folder)
  useEffect(() => {
    if (registerUpload) registerUpload((files, targetFolder) => handleFiles(files, targetFolder));
    return () => registerUpload?.(null);
  }, [registerUpload, handleFiles]);

  // Expose URL upload to parent (triggered from the upload split menu).
  useEffect(() => {
    if (registerUploadUrls) registerUploadUrls((urls, targetFolder) => handleUrls(urls, targetFolder));
    return () => registerUploadUrls?.(null);
  }, [registerUploadUrls, handleUrls]);

  // Expose explicit asset-replace to parent (sidebar / context-menu action).
  useEffect(() => {
    if (registerReplace) registerReplace((asset, file) => handleReplace(asset, file));
    return () => registerReplace?.(null);
  }, [registerReplace, handleReplace]);

  // Window-level drag detection so a drag starting anywhere on the page
  // (including over the asset grid) reveals the drop overlay.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e) => isExternalFileDrag(e.dataTransfer);
    const onEnter = (e) => { if (!hasFiles(e)) return; depth += 1; setDragging(true); };
    const onLeave = (e) => { if (!hasFiles(e)) return; depth -= 1; if (depth <= 0) { depth = 0; setDragging(false); } };
    const onOver = (e) => { if (hasFiles(e)) e.preventDefault(); };
    const onDropWin = () => { depth = 0; setDragging(false); };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDropWin);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDropWin);
    };
  }, []);

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
  };

  // ---- Paste to upload ----
  // Pasting an image/file from the clipboard uploads it directly; pasting a bare
  // media URL routes through the server-side fetch flow. Ignores pastes while the
  // user is typing in an input so it never hijacks normal text editing.
  useEffect(() => {
    const MEDIA_URL_RE = /^https?:\/\/\S+\.(jpe?g|png|gif|webp|avif|svg|bmp|tiff?|heic|mp4|webm|mov|mkv|avi|mp3|wav|ogg|m4a|aac|flac)(\?\S*)?$/i;

    const onPaste = (e) => {
      if (!profile) return;
      const t = e.target;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;

      const cd = e.clipboardData;
      if (!cd) return;

      // 1) Pasted files/images take priority (screenshots, copied image files).
      // Browsers expose these either via clipboardData.files OR clipboardData.items
      // (e.g. a copied screenshot), so collect from both.
      const fromFiles = Array.from(cd.files || []);
      const fromItems = Array.from(cd.items || [])
        .filter((it) => it.kind === 'file')
        .map((it) => it.getAsFile())
        .filter(Boolean);
      const all = [...fromFiles, ...fromItems];
      const seen = new Set();
      const mediaFiles = all.filter((f) => {
        if (!f || !/^(image|video|audio)\//.test(f.type)) return false;
        const key = `${f.name}-${f.size}-${f.type}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (mediaFiles.length) {
        e.preventDefault();
        handleFiles(mediaFiles);
        return;
      }

      // 2) Otherwise, a pasted plain-text media URL.
      const text = cd.getData('text/plain')?.trim();
      if (text && MEDIA_URL_RE.test(text)) {
        e.preventDefault();
        handleUrls([text]);
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [profile, handleFiles, handleUrls]);

  return (
    <>
      <ConflictDialog
        open={!!pending}
        conflicts={pending?.conflicts || []}
        totalCount={pending?.total || 0}
        onResolve={(choice, invalidate) => pending?.resolve(choice, invalidate)}
        onCancel={() => pending?.resolve(null)}
      />

      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => { if (e.target.files?.length) handleFiles(e.target.files); e.target.value = ''; }}
      />

      {/* Drop overlay across the page — only interactive while a file drag is active */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className={`fixed inset-0 z-40 ${dragging ? 'pointer-events-auto' : 'pointer-events-none'}`}
      >
        {dragging && (
          <div className="absolute inset-0 bg-sunken/90 flex items-center justify-center p-6">
            <div className="cd-float border-2 border-dashed border-brand/70 rounded-2xl px-14 py-12 text-center max-w-md">
              <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-brand/15 border border-brand/30 flex items-center justify-center">
                <UploadCloud className="w-7 h-7 text-brand" aria-hidden="true" />
              </div>
              <p className="text-foreground text-lg font-semibold">Drop files to upload</p>
              <p className="text-muted-foreground text-sm mt-1">
                {folder ? <>Destination: <span className="font-mono text-foreground">/{folder}</span></> : 'Uploading to Root'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Upload progress tray */}
      {uploads.length > 0 && (
        <div role="status" aria-live="polite" className="cd-vt-uploads fixed bottom-4 right-4 z-50 w-80 space-y-2">
          {uploads.filter((u) => u.status !== 'uploading').length >= 2 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  uploads.filter((u) => u.status !== 'uploading').forEach((u) => cancelDismiss(u.id));
                  setUploads((list) => list.filter((u) => u.status === 'uploading'));
                }}
                className="text-2xs font-medium text-muted-foreground hover:text-foreground px-2.5 py-1 rounded-full bg-popover border border-line transition-colors"
              >
                Clear finished
              </button>
            </div>
          )}
          {uploads.map((u) => (
            <div
              key={u.id}
              onMouseEnter={() => cancelDismiss(u.id)}
              onMouseLeave={() => { if (u.status === 'ready') scheduleDismiss(u.id, 2000); }}
              className="cd-reveal cd-float rounded-xl p-3"
            >
              <div className="flex items-center gap-2">
                {u.status === 'uploading' && <Loader2 className="w-4 h-4 text-brand animate-spin shrink-0" aria-hidden="true" />}
                {u.status === 'ready' && <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />}
                {u.status === 'failed' && <AlertTriangle className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />}
                <span className="text-sm font-medium text-foreground truncate flex-1">{u.name}</span>
                {u.status === 'uploading' && (
                  <span className="text-2xs text-muted-foreground tabular-nums shrink-0">{u.progress}%</span>
                )}
                {u.status === 'ready' && u.url && (
                  <button
                    type="button"
                    onClick={() => copyUploadUrl(u)}
                    title="Copy delivery URL"
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-2xs font-medium shrink-0 transition-colors ${
                      u.copied
                        ? 'border-success/30 bg-success/10 text-success'
                        : 'border-line text-muted-foreground hover:text-foreground hover:bg-fill-strong'
                    }`}
                  >
                    {u.copied ? <Check className="cd-pop w-3 h-3" aria-hidden="true" /> : <Link2 className="w-3 h-3" aria-hidden="true" />}
                    {u.copied ? 'Copied' : 'Copy URL'}
                  </button>
                )}
                {u.status !== 'uploading' && (
                  <button
                    type="button"
                    onClick={() => removeUpload(u.id)}
                    title="Dismiss"
                    aria-label={`Dismiss ${u.name}`}
                    className="p-1 rounded-md shrink-0 text-subtle hover:text-foreground hover:bg-fill-strong transition-colors"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {u.status === 'uploading' && (
                <div className="mt-2 h-1.5 rounded-full bg-fill-strong overflow-hidden">
                  <div className="cd-meter-fill bg-brand" style={{ transform: `translateX(${u.progress - 100}%)` }} />
                </div>
              )}
              {u.status === 'failed' && <p className="mt-1.5 text-2xs text-danger leading-snug">{u.error}</p>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
