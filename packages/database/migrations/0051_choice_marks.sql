-- Every operator mark on a choice, undos included, in order: who did what
-- and when. Rows are never updated or deleted by the app.

CREATE TABLE choice_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  choice_id uuid NOT NULL REFERENCES choices (id) ON DELETE CASCADE,
  action text NOT NULL
    CHECK (action IN ('mark_invoiced', 'undo_invoiced', 'mark_paid', 'undo_paid')),
  operator_email text NOT NULL CHECK (operator_email = lower(operator_email)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX choice_marks_choice_idx ON choice_marks (choice_id, created_at);
