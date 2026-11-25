-- Guide content: a player from either team hosts the lobby (not the admin); the What to bring list drops the
-- mousepad and headset.
update site_pages set body = replace(body,
  '- The admin (or the crew) hosts the lobby; nobody launches until the admin says so.',
  '- A player from either team hosts the lobby; nobody launches until the admin says so.')
where slug = 'rules';

update site_pages set body = replace(replace(body,
  E'- [ ] Mousepad\n', ''),
  E'- [ ] Headset with a mic (team comms run over Discord)\n', '')
where slug = 'players';
