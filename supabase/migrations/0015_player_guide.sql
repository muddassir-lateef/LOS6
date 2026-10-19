-- A third guide page ("What to bring") and a public guide: the Rules & info pages
-- can be read without signing in at /guide, so the link can be shared anywhere.

alter table site_pages drop constraint if exists site_pages_slug_check;
alter table site_pages add constraint site_pages_slug_check check (slug in ('rules', 'info', 'players'));

drop policy if exists "site pages: signed-in read" on site_pages;
drop policy if exists "site pages: everyone reads" on site_pages;
create policy "site pages: everyone reads" on site_pages for select to anon, authenticated using (true);
grant select on site_pages to anon;

insert into site_pages (slug, title, body) values
('players', 'What to bring', $md$
> **Players: go through this before you leave home.** Tick things off as you pack (the ticks stay on your phone).

## Gear
- [ ] **Your own mouse and keyboard.** The venue has some, but last time few people were happy with them. Bring the ones you play with.
- [ ] Mousepad
- [ ] Headset with a mic (team comms run over Discord)
- [ ] Phone charger or power bank

## Steam (the game runs on Steam at the venue)
- [ ] Your Steam **username**, not your email. You log in with the username.
- [ ] Your Steam password
- [ ] Steam Guard on your phone. Logging in on a new PC asks for a code, so have the Steam app signed in on your phone.

## Discord
- [ ] Your Discord email or username and password
- [ ] **Log in to Discord in your phone's web browser** (open discord.com and sign in). Then "Continue with Discord" on the LOS6 hub works with one tap, even if you only ever use the Discord app.

## If you're staying over
- [ ] Your ID (CNIC)
$md$)
on conflict (slug) do nothing;
