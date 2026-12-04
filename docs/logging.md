# Application logs

Use the shared helpers in `src/lib/log.ts` for troubleshooting events. They
write structured records to the runtime console; Vercel stores those records in
the deployment's **Logs** view. Local development logs appear in the terminal
running `npm run dev`.

```ts
import { logError, logInfo, logWarning } from "@/lib/log";

logInfo("Session signup started.", { sessionId });
logWarning("A signup returned an unexpected status.", { sessionId, status });
logError("Could not save a session signup.", error, { sessionId });
```

Each record includes an ISO timestamp, severity, environment, and stable
message. Errors include their name, message, and stack. Add identifiers that
help connect events, such as a session ID or operation name, but never log
passwords, access tokens, email addresses, or other personal data. Keep messages
stable so they are easy to search in production logs.

Expected validation outcomes should be returned to the user as normal action
results; reserve error logs for failures that need investigation. For a new
uncaught page error, the app's `error.tsx` and `global-error.tsx` boundaries
already log it automatically.

## Timetable history

Every successful insert, update, and delete on `public.session_timetables` is
also saved to `public.timetable_change_log`. The database trigger records the
acting user ID and role, timestamp, old and new timetable versions, and complete
old and new timetable data. This includes changes made by app actions, database
functions, and service-role jobs. Failed or rolled-back writes do not appear in
this history; those should be investigated in the application or Supabase
runtime logs.

Committee administrators can read the audit table through the database API;
its row policy blocks other signed-in users. For example, query recent changes
in Supabase SQL Editor:

```sql
select changed_at, session_id, operation, actor_id, actor_role,
       old_version, new_version, old_timetable, new_timetable
from public.timetable_change_log
order by changed_at desc
limit 100;
```

The audit trail starts when the migration is applied. It cannot reconstruct
changes made before that point.
