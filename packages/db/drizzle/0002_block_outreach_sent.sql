-- v0 invariant (spec §11.3): outreach_messages.status MUST NOT contain 'sent'.
-- Drizzle's text({ enum }) is a TypeScript-only constraint; the generated
-- migration emits plain `text NOT NULL DEFAULT 'draft'` and SQLite happily
-- accepts arbitrary values. These BEFORE triggers add the missing storage-
-- layer guard so bypassing the invariant requires editing this file, which
-- shows up in code review.
CREATE TRIGGER outreach_no_sent_insert
BEFORE INSERT ON outreach_messages
WHEN NEW.status NOT IN ('draft', 'approved', 'discarded')
BEGIN
  SELECT RAISE(ABORT, 'outreach_messages.status forbidden -- v0 cannot send (spec §11.3)');
END;
--> statement-breakpoint
CREATE TRIGGER outreach_no_sent_update
BEFORE UPDATE OF status ON outreach_messages
WHEN NEW.status NOT IN ('draft', 'approved', 'discarded')
BEGIN
  SELECT RAISE(ABORT, 'outreach_messages.status forbidden -- v0 cannot send (spec §11.3)');
END;
