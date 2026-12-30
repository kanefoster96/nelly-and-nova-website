-- Drill guides, from Kane's homework library (word for word; UK spelling, no
-- hyphens). Additive only. The drill page shows, in order:
--   What it is   = description (unchanged)
--   How to do it = steps (numbered)
--   Good to know = tips (the Important, tip, advice and rules lines)
--   Why          = why (the library's Purpose line)
-- Like the description, they're hidden from signed in users and only served
-- through nn_skill_details (trainers, or a drill unlocked for your own dog).

alter table public.skills
  add column if not exists why text,
  add column if not exists steps text[] not null default '{}',
  add column if not exists tips text[] not null default '{}';

-- Signed in users have no table wide read on skills, so these stay hidden.
revoke select (why, steps, tips) on public.skills from anon, authenticated;

drop function if exists public.nn_skill_details(text[]);
create function public.nn_skill_details(p_ids text[] default null)
returns table (id text, description text, video_library_id text, video_id text, video_url text, photos text[], why text, steps text[], tips text[])
language sql stable security definer set search_path = public
as $$
  select s.id, s.description, s.video_library_id, s.video_id, s.video_url, s.photos, s.why, s.steps, s.tips
  from public.skills s
  where (p_ids is null or s.id = any(p_ids))
    and (public.nn_is_admin()
         or exists (select 1 from public.dog_skills ds where ds.skill_id = s.id and public.owns_dog(ds.dog_id)));
$$;
revoke all on function public.nn_skill_details(text[]) from public, anon;
grant execute on function public.nn_skill_details(text[]) to authenticated, service_role;

-- Trainers save a drill's How to do it, Good to know and Why (blank items are dropped).
create or replace function public.nn_save_skill_guide(p_id text, p_why text, p_steps text[], p_tips text[])
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_steps text[] := array(select btrim(x) from unnest(coalesce(p_steps, '{}')) with ordinality as t(x, n)
                          where nullif(btrim(x), '') is not null order by n);
  v_tips text[] := array(select btrim(x) from unnest(coalesce(p_tips, '{}')) with ordinality as t(x, n)
                         where nullif(btrim(x), '') is not null order by n);
begin
  if not public.nn_is_admin() then raise exception 'Only trainers can edit the library.'; end if;
  if char_length(coalesce(v_why, '')) > 400 then raise exception 'Keep Why to 400 characters.'; end if;
  if cardinality(v_steps) > 20 then raise exception 'Up to 20 steps.'; end if;
  if cardinality(v_tips) > 10 then raise exception 'Up to 10 Good to know notes.'; end if;
  if exists (select 1 from unnest(v_steps || v_tips) x where char_length(x) > 400) then
    raise exception 'Keep each step and note to 400 characters.';
  end if;
  update public.skills set why = v_why, steps = v_steps, tips = v_tips, updated_at = now(), updated_by = auth.uid()
  where id = p_id;
  if not found then raise exception 'That drill isn''t in the library any more.'; end if;
end;
$$;
revoke all on function public.nn_save_skill_guide(text, text, text[], text[]) from public, anon;
grant execute on function public.nn_save_skill_guide(text, text, text[], text[]) to authenticated, service_role;

-- Kane's library: only fills drills whose guide is still empty.

-- 1
update public.skills set why = 'Teach the dog that "yes" means they''ve performed correctly and can collect a reward.',
  steps = array['Say "yes".', 'Immediately give the dog a food reward.', 'Repeat several times in short sessions.', 'Gradually start marking simple behaviours before rewarding.']::text[],
  tips = array['Important: The marker must always come before the reward. The dog should learn that "yes" means the reward is coming.']::text[]
where id = 'eng-yes-marker-charging' and why is null and steps = '{}' and tips = '{}';

-- 2
update public.skills set why = 'Reward the dog for continuing a behaviour rather than releasing them from it.',
  steps = array['Ask the dog to perform a behaviour, such as sit or down.', 'Once they''re in position, say "good".', 'Deliver the food to the dog while they remain in position.', 'Repeat to build duration.']::text[],
  tips = array['Important: "Good" means keep doing what you''re doing. Don''t use it as a release cue.']::text[]
where id = 'eng-good-marker' and why is null and steps = '{}' and tips = '{}';

-- 3
update public.skills set why = 'Teach the dog to understand when they''re allowed to collect food from the floor.',
  steps = array['Place a piece of food on the floor.', 'Say "get it".', 'Allow the dog to collect it.', 'Repeat until the dog understands the marker.']::text[],
  tips = array['Important: Keep "get it" separate from "yes". Yes means come and collect the reward from you; get it means go to the food.']::text[]
where id = 'eng-get-it-marker' and why is null and steps = '{}' and tips = '{}';

-- 4
update public.skills set why = 'Use food delivery to encourage the correct position and movement.',
  steps = array['For heel, reward beside your left leg.', 'For a sit or down, deliver food where you want the dog to maintain their position.', 'For backwards movement, reward behind the dog.', 'For engagement, reward close to your body.']::text[],
  tips = array['Tip: Where you deliver the reward can influence where the dog chooses to position themselves next.']::text[]
where id = 'eng-reward-placement' and why is null and steps = '{}' and tips = '{}';

-- 5
update public.skills set why = 'Stop the dog relying on seeing food before choosing to work.',
  steps = array['Keep food hidden in a pocket or treat pouch.', 'Ask for a known behaviour.', 'Mark the correct response with "yes".', 'Produce the food only after marking.', 'Gradually practise in different environments.']::text[],
  tips = array['Important: The dog should respond to your communication, not simply follow visible food.']::text[]
where id = 'eng-rewards-out-of-sight' and why is null and steps = '{}' and tips = '{}';

-- 6
update public.skills set why = 'Build the dog''s motivation to work with the handler.',
  steps = array['Start in a quiet environment.', 'Encourage the dog to engage with you.', 'Reward attention and interaction.', 'Gradually introduce more distractions.', 'Keep sessions short and finish while the dog is still motivated.']::text[],
  tips = array['Tip: Don''t immediately make the exercise harder if food motivation drops. Reduce distractions and rebuild successful repetitions.']::text[]
where id = 'eng-food-engagement' and why is null and steps = '{}' and tips = '{}';

-- 7
update public.skills set why = 'Teach the dog to turn their attention away from a distraction and back to the handler.',
  steps = array['Wait for the dog to notice a distraction.', 'Clearly say their name.', 'Give one or two quick lead tugs if needed to get their attention.', 'The moment they turn towards you, say "yes".', 'Move backwards away from the trigger while feeding several small treats.', 'Say "let''s go" and continue walking away.']::text[],
  tips = array['Finish every redirect with the dog no longer looking at or moving towards the trigger.', 'Don''t wait until the dog is completely fixated before helping.', 'If they repeatedly become stuck, you''re probably too close or the distraction is too difficult.', 'Create more distance and practise again.']::text[]
where id = 'eng-redirect-to-handler' and why is null and steps = '{}' and tips = '{}';

-- 8
update public.skills set why = 'Move from helping the dog disengage to allowing them to make the correct choice independently.',
  steps = array['Allow the dog to notice a trigger.', 'Give them a moment to make their own decision.', 'If they look away independently, immediately mark "yes" and reward.', 'If they become stuck staring or following the trigger, step in with a standard redirect.', 'Gradually increase the opportunities for independent disengagement.']::text[],
  tips = array['Important: Don''t helicopter parent the dog by redirecting every time they look at something. We want them to learn to make good choices themselves.']::text[]
where id = 'eng-independent-redirects' and why is null and steps = '{}' and tips = '{}';

-- 9
update public.skills set why = 'Practise turning attention away from something interesting and back to the handler.',
  steps = array['Throw a piece of food away from you.', 'Say "get it".', 'Allow the dog to eat it.', 'Call their name.', 'Use a quick lead tug if necessary.', 'When they turn back towards you, say "yes" and reward.']::text[],
  tips = array['Progression: Start with easy repetitions before practising around smells, people and dogs.', 'Important: Build hundreds of successful repetitions before expecting the dog to disengage from very difficult distractions.']::text[]
where id = 'eng-redirect-around-food' and why is null and steps = '{}' and tips = '{}';

-- 10
update public.skills set why = 'Help the dog remain calm around triggers without becoming overwhelmed.',
  steps = array['Find a distance where the dog can notice the trigger but still engage with you.', 'Allow them to observe.', 'Reward calm behaviour and voluntary disengagement.', 'If they become fixated, increase distance and use a redirect if necessary.', 'Gradually reduce the distance as their confidence improves.']::text[],
  tips = array['Tip: Think of the dog''s threshold as a bucket. Triggers fill the bucket, while time and distance allow it to drain. If the bucket overflows, the dog may struggle to process instructions or engage with you.', 'Important: Don''t repeatedly expose the dog at a distance where they''re already struggling. Work below threshold and build gradually.']::text[]
where id = 'mind-threshold-training' and why is null and steps = '{}' and tips = '{}';

-- 11
update public.skills set why = 'Prevent the dog rehearsing unwanted reactions while rewarding calm alternatives.',
  steps = array['Avoid getting unnecessarily close to triggers.', 'Watch for the early signs of fixation.', 'Interrupt unwanted behaviour promptly using the agreed training communication.', 'Create distance and help the dog disengage.', 'Reward calm behaviour and loose lead walking.']::text[],
  tips = array['Important: Every successful lunge can reinforce the habit. The goal is to prevent the behaviour becoming rewarding and make calm choices more worthwhile.']::text[]
where id = 'mind-interrupting-lunging-and-barking' and why is null and steps = '{}' and tips = '{}';

-- 12
update public.skills set why = 'Teach the dog to follow upward lead pressure into a sit.',
  steps = array['Apply gentle, steady upward pressure.', 'Say "sit".', 'The moment the dog''s bottom touches the floor, release the pressure.', 'Say "yes" and reward to release, or "good" and reward to maintain the sit.']::text[],
  tips = array['Important: Pressure must disappear immediately when the dog completes the behaviour.']::text[]
where id = 'sk-lead-pressure-sit' and why is null and steps = '{}' and tips = '{}';

-- 13
update public.skills set why = 'Teach the dog to follow downward pressure into a down.',
  steps = array['Apply gentle downward lead pressure.', 'Say "down".', 'Use food to help guide the dog down if they don''t yet understand.', 'The moment they''re lying down, release the pressure.', 'Mark and reward.']::text[],
  tips = array['Important: Don''t maintain pressure once the dog is in position.']::text[]
where id = 'sk-lead-pressure-down' and why is null and steps = '{}' and tips = '{}';

-- 14
update public.skills set why = 'Teach the dog to move forwards in response to lead pressure.',
  steps = array['Position the dog between you and a wall where appropriate.', 'Apply gentle forward pressure.', 'Encourage the dog to step forwards.', 'The moment they take the correct step, release the pressure.', 'Mark "yes" and reward.']::text[],
  tips = array['Progression: Begin by rewarding one step, then gradually build more movement.']::text[]
where id = 'sk-lead-pressure-forward' and why is null and steps = '{}' and tips = '{}';

-- 15
update public.skills set why = 'Teach the dog to reverse in response to backward lead pressure.',
  steps = array['Position the dog beside a wall.', 'Apply gentle backward pressure.', 'Hold the pressure steadily.', 'The moment the dog takes a step backwards, release the pressure.', 'Say "yes" and reward.']::text[],
  tips = array['Tip: Reward even one successful step initially. Build the number of steps as the dog understands the exercise.']::text[]
where id = 'sk-lead-pressure-backwards' and why is null and steps = '{}' and tips = '{}';

-- 16
update public.skills set why = 'Teach the dog to enter their crate in response to lead communication.',
  steps = array['Stand facing the crate.', 'Apply gentle forward lead pressure towards it.', 'Say "in" or "up".', 'The moment the dog enters, release the pressure.', 'Mark "yes" and reward inside the crate.']::text[],
  tips = array['Important: Make sure the release of pressure happens immediately when the dog enters.']::text[]
where id = 'sk-lead-pressure-crate' and why is null and steps = '{}' and tips = '{}';

-- 17
update public.skills set why = 'Reintroduce clear loose lead expectations during training and walking.',
  steps = array['Put the slip lead on for the agreed training sessions.', 'Keep the lead slack wherever possible.', 'If the dog reaches the end and begins leaning into it, use the agreed "ah ah" marker.', 'Give a quick, light lead pop.', 'Immediately return to a slack lead.', 'Reward calm walking and engagement.']::text[],
  tips = array['Important: The lead should be slack approximately 99% of the time. It should not become a constant source of pressure.']::text[]
where id = 'mind-slip-lead-reintroduction' and why is null and steps = '{}' and tips = '{}';

-- 18
update public.skills set why = 'Teach the dog the exact position expected during heel work.',
  steps = array['Bring the dog to your left hand side.', 'Position their shoulder beside your left leg.', 'Ask for "heel".', 'Begin walking together.', 'Reward when the dog maintains the correct position.']::text[],
  tips = array['The two heel rules: No sniffing while in heel. Stay on the handler''s left side.', 'Important: Keep the lead loose but short enough to prevent the dog dropping their head to sniff. If they drift away, calmly guide them back into position.']::text[]
where id = 'sk-establishing-heel' and why is null and steps = '{}' and tips = '{}';

-- 19
update public.skills set why = 'Help the dog understand the difference between walking freely and working in heel.',
  steps = array['Loose lead walking: Sniffing is allowed. Exploring is allowed. The dog must not pull.', 'Heel: Dog stays beside the handler''s left leg. No sniffing. Focus is on walking together until released.']::text[],
  tips = array['Important: Release heel with "okay". This tells the dog they''re free to explore again.']::text[]
where id = 'sk-loose-lead-walking-vs-heel' and why is null and steps = '{}' and tips = '{}';

-- 20
update public.skills set why = 'Gradually build the length of time the dog can maintain heel.',
  steps = array['Ask for heel.', 'Walk for a short period.', 'Reward while the dog remains in position.', 'Release with "okay".', 'Allow a sniff break.', 'Repeat, gradually increasing the duration.']::text[],
  tips = array['Tip: Several short successful heel bursts are better than expecting one long heel too soon.']::text[]
where id = 'sk-building-heel-duration' and why is null and steps = '{}' and tips = '{}';

-- 21
update public.skills set why = 'Teach the dog to match the handler''s speed.',
  steps = array['Ask for heel.', 'Randomly speed up or slow down.', 'The dog should adjust their pace while staying beside your left leg.', 'Say "good" and reward when they maintain position.']::text[],
  tips = '{}'::text[]
where id = 'sk-changing-pace-in-heel' and why is null and steps = '{}' and tips = '{}';

-- 22
update public.skills set why = 'Teach the dog to stop when the handler stops.',
  steps = array['Walk in heel.', 'Randomly stop.', 'The dog should stop beside your left leg.', 'Say "good" and reward.', 'Continue walking.']::text[],
  tips = array['Watch out for: The dog walking ahead or sitting automatically when you stop. Reward the correct position you want to build.']::text[]
where id = 'sk-heel-stops' and why is null and steps = '{}' and tips = '{}';

-- 23
update public.skills set why = 'Improve the dog''s ability to maintain heel position through turns.',
  steps = array['Ask for heel.', 'Walk in a circle to the left.', 'Repeat in a circle to the right.', 'Reward the dog for staying beside you throughout the movement.']::text[],
  tips = array['Important: The dog should follow your movement without drifting away from heel.']::text[]
where id = 'sk-heel-circles' and why is null and steps = '{}' and tips = '{}';

-- 24
update public.skills set why = 'Teach the dog to reverse while maintaining heel position.',
  steps = array['Position the dog on your left, with their shoulder beside your left leg.', 'Take a few steps backwards.', 'Encourage the dog to reverse with you.', 'Reward them for maintaining their position.']::text[],
  tips = array['Tip: Practise beside a wall to prevent the dog drifting sideways.']::text[]
where id = 'sk-walking-backwards-in-heel' and why is null and steps = '{}' and tips = '{}';

-- 25
update public.skills set why = 'Teach the dog that heel position doesn''t always mean sitting.',
  steps = array['Use a food lure in your left hand.', 'Guide the dog beside your left leg.', 'Reward when they remain standing.', 'If they sit, use the lure to guide them backwards until they stand again.', 'Mark "yes" and reward.']::text[],
  tips = array['Progression: Once confident with an open hand lure, use a closed fist in front of the dog''s face to guide them without touching their nose.']::text[]
where id = 'sk-standing-in-heel' and why is null and steps = '{}' and tips = '{}';

-- 26
update public.skills set why = 'Confirm the dog understands heel before introducing accountability.',
  steps = array['Practise the four main heel drills: Changing pace. Stopping. Circles. Walking backwards.', 'Make sure the dog can maintain their position through each exercise.']::text[],
  tips = array['Important: First establish understanding. Only once the dog can confidently perform the behaviour should you begin progressing towards accountability.']::text[]
where id = 'sk-heel-accountability-preparation' and why is null and steps = '{}' and tips = '{}';

-- 27
update public.skills set why = 'Build a reliable recall that finishes in the correct heel position.',
  steps = array['Start with the dog a short distance away.', 'Call them towards you.', 'Encourage them into heel on your left.', 'Mark "yes" when they reach the correct position.', 'Reward beside your left leg.']::text[],
  tips = array['Progression: Gradually increase distance and introduce distractions once the dog is successful.']::text[]
where id = 'eng-recall-to-heel' and why is null and steps = '{}' and tips = '{}';

-- 29
update public.skills set why = 'Teach the dog to move backwards on a verbal cue.',
  steps = array['Position the dog beside a wall.', 'Apply gentle backward lead pressure.', 'Say "back".', 'The moment they step backwards, release the pressure.', 'Mark "yes" and reward.']::text[],
  tips = array['Progression: Gradually introduce the verbal command before applying pressure, allowing the dog to respond independently.']::text[]
where id = 'sk-back-command' and why is null and steps = '{}' and tips = '{}';

-- 31
update public.skills set why = 'Reduce dependence on visible food while retaining clear hand guidance.',
  steps = array['Begin by guiding the dog with food in an open hand.', 'Once they understand the movement, close your fist.', 'Use the closed fist to guide the same movement.', 'Reward after the dog completes it.']::text[],
  tips = array['Important: The food should eventually be delivered from your other hand or treat pouch, rather than always being visible in the lure.']::text[]
where id = 'sk-closed-fist-luring' and why is null and steps = '{}' and tips = '{}';

-- 32
update public.skills set why = 'Teach the dog to maintain a position without needing constant reminders.',
  steps = array['Ask the dog to sit or down.', 'Move a small distance away.', 'Return and reward if they remain in position.', 'Gradually increase movement and distance.', 'Introduce more distractions as they become reliable.']::text[],
  tips = array['Important: Build the behaviour gradually. Don''t make the exercise harder than the dog can manage.']::text[]
where id = 'sk-implied-stays' and why is null and steps = '{}' and tips = '{}';

-- 33
update public.skills set why = 'Build duration and self control around food.',
  steps = array['Ask the dog to sit.', 'Keep them in position.', 'Present food without allowing them to break the sit.', 'Say "good" and reward while they remain sitting.', 'Release with "yes" or "okay" when finished.']::text[],
  tips = array['Watch out for: The dog getting up as soon as food appears. Make the exercise easier if they repeatedly break position.']::text[]
where id = 'sk-sit-stay-with-food' and why is null and steps = '{}' and tips = '{}';

-- 34
update public.skills set why = 'Build calm duration in the down position.',
  steps = array['Ask for down.', 'Reward with "good" while the dog remains down.', 'Gradually increase the time between rewards.', 'Release with "okay".']::text[],
  tips = array['Important: Deliver rewards in a way that doesn''t encourage the dog to get up.']::text[]
where id = 'sk-down-stays' and why is null and steps = '{}' and tips = '{}';

-- 37
update public.skills set why = 'Build engagement, motivation and a useful reward outside of food.',
  steps = array['Practise short play sessions with clear starts and finishes.', 'Encourage the dog to interact with you and the toy, rather than simply becoming excited by the toy itself.', 'Build the dog''s ability to engage, disengage and return to play.']::text[],
  tips = array['Important: Keep play structured rather than allowing the dog to become overly excited or disengaged from the handler.']::text[]
where id = 'eng-structured-play' and why is null and steps = '{}' and tips = '{}';

-- 39
update public.skills set why = 'Teach the dog that "get it" means they can go and collect the toy.',
  steps = array['Present or throw the toy, say "get it", and allow the dog to collect it.', 'Use the marker consistently so the dog understands when they''re allowed to take the toy.']::text[],
  tips = '{}'::text[]
where id = 'eng-get-it-with-toys' and why is null and steps = '{}' and tips = '{}';

-- 43
update public.skills set why = 'Help owners understand arousal and threshold.',
  steps = array['Imagine the dog''s arousal as a bucket: Triggers fill the bucket. Distance and time allow it to drain. When the bucket overflows, the dog may become unable to process instructions.', 'Move away from triggers when necessary and allow the dog time to settle before asking for more training.']::text[],
  tips = array['Important: Repeatedly working above threshold can make progress harder. Build the dog''s capacity by working at manageable distances.']::text[]
where id = 'mind-bucket-exercise' and why is null and steps = '{}' and tips = '{}';

-- 44
update public.skills set why = 'Build a positive and reliable crate behaviour.',
  steps = array['Practise sending the dog into the crate using the agreed cue, rewarding them inside and gradually building duration.', 'Use the crate as a predictable place to settle rather than only somewhere the dog goes when training ends.']::text[],
  tips = '{}'::text[]
where id = 'mind-crate-work' and why is null and steps = '{}' and tips = '{}';
