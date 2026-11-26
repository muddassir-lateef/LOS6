-- "What to bring" (site_pages 'players') tells people about the sign-in QR (migration 0087): signed up before
-- but can't get into the app? Ask an admin for your code.
update public.site_pages set body = replace(body,
    E'- [ ] **Log in to Discord in your phone''s web browser** (open discord.com and sign in). Then "Continue with Discord" on the LOS6 hub works with one tap, even if you only ever use the Discord app.\n',
    E'- [ ] **Log in to Discord in your phone''s web browser** (open discord.com and sign in). Then "Continue with Discord" on the LOS6 hub works with one tap, even if you only ever use the Discord app.\n- [ ] Can''t get into the LOS6 app at the venue? **Ask an admin for your sign-in QR code.** Scan it with your phone camera and you''re in your own account, no Discord needed.\n'),
    updated_at = now()
where slug = 'players' and body not like '%sign-in QR code%';
