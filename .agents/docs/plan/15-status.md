# Service status

How a service tells the user what is wrong and how to fix it. Agreed on 2026-12-26 and built on 2026-12-27, except for what the UI shows.

## Agreed

- The Services list shows a tag on each service that says why it is down, such as "Needs setup" or "Crashed". Clicking the service shows everything needed to fix it, including the author's own message.
- The tag's color shows how bad it is: red, orange or yellow.
- Authors report errors by throwing, as before. They get one function, `warn()`, given to `start`, for a service that still works.

### Statuses

Cove picks the tag and color from the status, so they mean the same in every plugin.

| Status | Tag | Color | When | Set by |
|---|---|---|---|---|
| `needsSetup` | Needs setup | red | stopped until the user changes something | runner or core |
| `crashed` | Crashed | orange | the plugin's process ended; Cove starts it again | core |
| `failing` | Failing | orange | `start()` or a timer threw an ordinary error; it is tried again | runner or core |
| `waiting` | Waiting | yellow | a service it depends on is not running | core |
| `warning` | Warning | yellow | works, but the author has a warning | runner |
| `starting` | Starting | none | first start, or after its settings were saved | core |
| `working` | Working | none | all is well | runner |
| `off` | Off | grey | its plugin is turned off, not installed or could not be loaded; the message says which | core |

The warning icon in the sidebar shows only for red and orange.

### One state, everywhere

The same type goes from the runner to core and from core to the browser. It is in `src/protocol/plugin.ts`.

```ts
interface ServiceState {
  status: ServiceStatus;
  message: string | null;  // short: "Canvas rejected the API key"
  details: string | null;  // long: how to fix it
  setting: string | null;  // the setting to mark in the form
}
```

The list shows the tag and `message`. The service's form shows all of it, and marks the setting.

### For authors

```ts
throw new SettingError('Canvas rejected the API key', {
  setting: 'token',
  details: 'Make a new one in Canvas under Account > Settings.',
});

warn('The API key expires in 3 days', { setting: 'token' });
warn(null);  // clears it
```

- Both options can be left out.
- `SettingError` is for anything only the user can fix, so also for a course that does not exist. Any other error is `failing`: its message is shown, and its stack is only logged.
- A service has one warning at a time. A new one replaces it, and stopping the service clears it.
- With several problems at once, the user sees a `SettingError` first, then an ordinary error, then the warning. When the error clears, the warning shows again.

### Blaming the right service

Calendar calls `settings.account.fetch()`, and Account's token has expired. The error comes out in Calendar's timer, but the token is in Account's settings. Cove finds out by itself: **the service whose method threw the `SettingError` gets the blame.** Account needs setup, and Calendar shows "Waiting for Account". The author does nothing for this.

- What Calendar gets as `account` is a thin wrapper (`shareService` in `entry.ts`) that remembers which errors came from Account.
- It only remembers. If Calendar catches the error and carries on, nobody is blamed. If it throws the same error again, Account is. If it throws a new `SettingError`, Calendar is.
- A `SettingError` thrown while a widget calls a method counts too: that service needs setup.
- An ordinary error is not passed on: then Calendar is "Failing".
- If Account throws a `SettingError` because Calendar gave it something wrong, Account is blamed. The author avoids this by letting Calendar throw it.
- Advice for authors: throw when the service is broken, and return a normal outcome that the caller should handle, such as "no such calendar".

An earlier version had a `service` option on `SettingError`. The owner asked why an author should have to type that.

### Core and the runner

- While `start()` runs, the runner holds back problems and warnings. When it finishes, the runner sends the state as it is then, before it answers `service.start`. That also clears an old error.
- During a retry, core keeps showing `failing` or `crashed` until the start succeeds. Otherwise a broken service would look fine for up to 30 s. After a crash, a service that depends on another shows "Waiting for" and "Starting" in between.
- A state is skipped only when all of it is the same as the last one.
- Core names the setting when something in the settings is missing or does not exist any more.
- The state is only in memory, never in the database. After a restart of Cove or of the plugin's process, a service that needed setup is tried again, and finds the same problem or works. So a rejected token is tried once more each time. The owner chose this on 2026-12-27; before, "needs setup" was saved to avoid that.

### Not included

- A status for a plugin itself. That belongs to the Plugins page. Until then, a plugin with no services fails only in the log.
- A history of past problems, progress, and notifications.

## Considered

- **Authors only throw:** the fewest concepts, but a working service cannot warn.
- **Throwing plus `warn()`:** chosen by the owner. The author has to clear a warning.
- **Authors set the tag, color and text:** the most freedom, but tags would differ per plugin, and a crashed process cannot report its own crash.
