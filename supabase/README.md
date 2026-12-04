# Supabase setup

1. Open the Supabase project SQL Editor.
2. Run the complete contents of [schema.sql](./schema.sql).
3. In **Project Settings → API Keys**, copy the Project URL and publishable key.
4. Create a local `.env.local` file from `.env.example` and enter those values.
5. Never put a service-role key in frontend code or commit secrets to GitHub.

## Create the trainer account

The trainer should be created through Supabase Authentication (email/password). After creating the account, run the following SQL in the SQL Editor, replacing the email with the trainer's login email:

```sql
insert into public.trainer_settings (user_id, display_name)
select id, 'Personal Trainer'
from auth.users
where email = 'TRAINER_LOGIN_EMAIL'
on conflict (user_id) do nothing;
```

Then sign in to the trainer dashboard. The trainer account can manage its own slots and read its own bookings.

## Privacy and booking integrity

- Public visitors can read availability slot date/time/status only. Do not store client names or contact details in availability slots.
- Booking records have no anonymous read policy.
- Public bookings must be submitted through `create_public_booking`, which locks the selected slot and rejects a second booking.
- Email delivery and Google Calendar OAuth are added as server-side integrations in a later stage.
- The Google Calendar connection and event identifiers must never be exposed to public visitors.
