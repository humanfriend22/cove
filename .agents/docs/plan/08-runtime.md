# Plugin runtime

## Agreed

- One Node process per plugin for now. A worker option (chosen by the plugin) may come later.
- Plugins never use the transport directly; the SDK sends the messages (`11-protocol.md`). Only plain data crosses.
