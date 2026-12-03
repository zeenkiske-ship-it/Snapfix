# SnapFix
Connected to the SnapFix Supabase project in Singapore. Serve this folder through localhost (e.g. `python -m http.server 8000`) or HTTPS; open index.html through the server.

Administrator setup: Supabase dashboard > Authentication > Users > Add user (email and password, confirm email). Copy the user UUID, then run in SQL Editor:

```sql
insert into public.admins (user_id, full_name) values ('REPLACE_WITH_USER_UUID', 'Barangay Administrator');
```

Log in with that email and password. The public feed and uploaded photos are public; do not upload private information. Public uploads are limited to JPEG, 2 MB each; add server-side abuse controls and moderation before public production deployment. Failed report inserts after photo upload can leave orphan photos for administrator cleanup. No existing browser data was migrated. The feed loads up to 1000 newest records and refreshes every 15 seconds while in resident view.
