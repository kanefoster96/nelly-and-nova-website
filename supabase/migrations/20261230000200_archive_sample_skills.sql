-- The 16 sample skills from August (eng-name, sk-sit, mind-calm, ...) are
-- replaced by Kane's library. Archived, not deleted: no dog has them, and
-- archived drills are hidden and left out of every bar.
update public.skills
set archived_at = now(), updated_at = now()
where archived_at is null
  and id in ('eng-name', 'eng-checkin', 'eng-watch', 'eng-disengage', 'eng-play',
             'mind-calm', 'mind-settle', 'mind-frustration', 'mind-noise', 'mind-impulse',
             'sk-sit', 'sk-stay', 'sk-recall', 'sk-loose', 'sk-heel', 'sk-place');
