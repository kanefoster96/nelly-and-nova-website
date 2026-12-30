-- Signed out visitors can't read the skills library at all. The website no
-- longer shows skills, and the app reads them signed in, where a drill's how
-- to do it and media come only through nn_skill_details (trainers, or an
-- owner whose dog has it unlocked). The old table grant to anon would have
-- let anyone read every description and video ID.
revoke all on public.skills from anon;
revoke all on public.dog_skills from anon;
