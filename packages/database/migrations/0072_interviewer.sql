-- The interviewer has no name now. Only the word for who wrote a message
-- changes: every message stays as it was.
ALTER TABLE interview_messages
  DROP CONSTRAINT interview_messages_role_check,
  DROP CONSTRAINT interview_messages_check1;
UPDATE interview_messages SET role = 'interviewer' WHERE role = 'roald';
ALTER TABLE interview_messages
  ADD CHECK (role IN ('interviewer', 'user')),
  ADD CHECK (role = 'interviewer' OR model_usage_id IS NULL);
