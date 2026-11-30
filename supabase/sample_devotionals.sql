-- Sample devotionals for testing: today (Africa/Lagos) through 3 days ahead.
-- Scripture: King James Version (public domain). Re-runnable.
insert into public.devotionals (publish_date, title, scripture_ref, scripture_text, body, prayer, author_name) values
(
  (now() at time zone 'Africa/Lagos')::date,
  'A Lamp for the Next Step',
  'Psalm 119:105',
  'Thy word is a lamp unto my feet, and a light unto my path.',
  E'A lamp in the ancient world didn''t light up the whole road. It threw just enough light for the next few steps.\n\nWe often want God to show us the whole map: the course, the career, the city we''ll live in. Instead He gives us His word for today. That''s not a lack of guidance; it''s a kind of guidance that keeps us close to Him.\n\nToday, instead of asking for the whole path, ask for the next step. Read slowly. Notice which line stays with you, and carry it into your lectures, your conversations and your quiet moments.',
  'Lord, thank You that I don''t need to see the whole road to walk it with You. Light my next step today. Amen.',
  'Godly Brain Team'
),
(
  (now() at time zone 'Africa/Lagos')::date + 1,
  'Renewed, Not Conformed',
  'Romans 12:2',
  'And be not conformed to this world: but be ye transformed by the renewing of your mind, that ye may prove what is that good, and acceptable, and perfect, will of God.',
  E'Campus life pushes on us from every side: what to wear, what to chase, what to laugh at, what to ignore.\n\nPaul doesn''t tell us to fight that pressure with willpower alone. He says transformation comes through a renewed mind. What we read, think about and return to each day slowly reshapes us.\n\nThat''s part of why we read together. Every page is a small act of renewal.',
  'Father, renew my mind today. Where I''ve been shaped by the world, reshape me by Your truth. Amen.',
  'Godly Brain Team'
),
(
  (now() at time zone 'Africa/Lagos')::date + 2,
  'Iron Sharpens Iron',
  'Proverbs 27:17',
  'Iron sharpeneth iron; so a man sharpeneth the countenance of his friend.',
  E'Sharpening needs contact. Two blades that never touch can''t make each other sharper.\n\nYour chapter isn''t just a reading club; it''s a place to be sharpened. That means sharing what you''re learning, asking honest questions and sometimes being corrected.\n\nWho in your chapter could you encourage today? Send them a message, or share a reflection below.',
  'Lord, give me friends who sharpen me, and make me that kind of friend to others. Amen.',
  'Godly Brain Team'
),
(
  (now() at time zone 'Africa/Lagos')::date + 3,
  'Wisdom Asked For',
  'James 1:5',
  'If any of you lack wisdom, let him ask of God, that giveth to all men liberally, and upbraideth not; and it shall be given him.',
  E'Notice two things about how God gives wisdom: liberally, and without reproach. He doesn''t sigh at your question or remind you of the last time you got it wrong.\n\nBefore your next exam, decision or difficult conversation, ask. Then keep reading, because wisdom often arrives through the pages you''re already turning.',
  'God of all wisdom, I''m asking. Give generously, and help me recognise Your answer when it comes. Amen.',
  'Godly Brain Team'
)
on conflict (publish_date, chapter_id) do nothing;
