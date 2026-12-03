-- ReelFlow AI — Phase 3: Google Drive folder watch.
-- * reels.validation: per-platform eligibility from Drive metadata
--   { "status": "ok" | "issues" | "pending", "checked_at": "...",
--     "instagram": { "ok": bool, "errors": [...], "warnings": [...] },
--     "facebook":  { ... } }
-- * reels.drive_removed_at: set when the file is trashed, deleted or moved out
--   of the watched folder (cleared if it comes back). The row is kept.

alter table public.reels
  add column validation jsonb
    check (validation is null or jsonb_typeof(validation) = 'object'),
  add column drive_removed_at timestamptz;

create index reels_drive_removed_at_idx on public.reels (drive_removed_at)
  where drive_removed_at is not null;

-- Reels whose Drive metadata wasn't ready yet (Drive processes uploads).
create index reels_validation_pending_idx on public.reels ((validation ->> 'status'))
  where validation ->> 'status' = 'pending';
