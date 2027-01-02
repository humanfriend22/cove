# Access: reverse proxies and login portals

Agreed on 2027-01-01. The origin check is built, the rest is not.

**Why:** Cove should work well behind a reverse proxy and a login portal (such as Authelia, Authentik or Cloudflare Access), and also work without either, so that it is easy to set up and preview.

## Agreed

- **Cove has no login of its own.** Whoever can reach it has full control, including installing plugins, which run code. Keeping others out is the job of a portal, a VPN or the network.
- **It works without setup** at any address, like a normal server. The Compose file decides whether port 3000 is published or only a proxy can reach it. The plain Compose file publishes port 3000 to the local network, so a Cove on a Pi can be previewed from a laptop.
- **A proxy must pass on the original `Host`.** Caddy and Traefik do by default. nginx needs `proxy_set_header Host $http_host;`, next to its lines for WebSockets.
- **When Cove cannot connect, the UI says why** and what to do.
- This replaces the earlier rule that login has to exist before Cove listens on anything but `127.0.0.1`.

### Claude's choices

Made while writing this down, after the owner approved the design. The owner was told of them, and has not confirmed them one by one.

- The address `POST /cove/api/access`, and its answer `{ allowed }`.
- The message about a proxy that does not pass WebSockets.
- The UI never reloads by itself.
- This is built before step 9 of `13-build-order.md`.

### Approaches considered

| Approach | Why or why not |
|---|---|
| Login left to another container | **chosen.** Nothing to maintain in Cove, and portals do it better (passkeys, 2FA) |
| An optional password in Cove | safer on a home network, but Cove would own sessions, resets and slowing down guesses, and people with a portal would log in twice |
| Trusting a portal's `Remote-User` header | useless with one user, and anyone who reaches Cove directly can fake it |

### Not included

- Several users, or showing who is signed in.
- Running under a path, such as `example.com/cove-app/`. Cove's addresses are absolute, so it needs its own domain or subdomain.
- HTTPS in Cove itself. The proxy does that.

## The origin check

The check in `src/api/origin.ts` is for the WebSocket and uploads. It is not a login: it stops other websites open in the same browser from using Cove. A request is allowed when its `Origin` matches `Host`, port included. No `X-Forwarded-*` header is trusted.

**Given up for this:** a website can point its own domain at Cove's address (DNS rebinding). Both headers then match, so the check lets it in. This mainly matters when port 3000 is published, since a proxy normally does not pass on a domain it does not know.

| Approach | Why or why not |
|---|---|
| Only compare `Origin` with `Host` | **chosen.** No setting, and any address works |
| Also allow only `localhost`, IP addresses, `*.local` and a setting `COVE_ORIGINS` | stops DNS rebinding, but every proxy needs the setting. Agreed first, then replaced on the same day |
| No check | any website the user visits could control Cove |

## Saying why it cannot connect

A browser does not tell a page why a WebSocket was refused. After a failed connection, the UI sends `POST /cove/api/access`, with `redirect: 'manual'`. Cove answers `{ allowed: boolean }` from the origin check. It is a `POST` because browsers leave out `Origin` on a `GET` to the same site.

| Answer | Means | The UI |
|---|---|---|
| `allowed: false` | the proxy changes `Host` | says that the proxy must pass on the original `Host` |
| a redirect, a 4xx, or anything that is not Cove's JSON | the portal wants a login | shows "Signed out" with a button that reloads the page, which leads to the portal |
| `allowed: true`, several times in a row | the proxy does not pass WebSockets | says so |
| a 5xx, or no answer | Cove or the proxy is down | keeps retrying, as now |

- The UI keeps retrying in every case. It never reloads by itself, so unsaved work is not lost.
- The ping every 10 seconds, which exists already, should keep a proxy from closing a quiet connection.

## Deploying

Two examples for the documentation:

- **Plain:** the current `docker-compose.yml`, with a comment that anyone on the network can control Cove, and that `127.0.0.1:3000:3000` limits it to this computer.
- **With a proxy and a portal:** Cove has no `ports`, only a network shared with the proxy.

Two things to warn about:

- With a portal, port 3000 must not stay published, or people can go around the portal. Other containers on the same network can still reach Cove directly.
- Signing out of the portal does not close a Cove tab that is already connected. It stays connected until the connection drops.

## Steps

1. **Done:** the new rule in `src/api/origin.ts`.
2. `POST /cove/api/access` in `src/api/`, using the same check but without refusing.
3. Asking it after a failed connection in `src/ui/src/data/cove.svelte.ts`, and the messages in `ConnectionStatus.svelte`. How they look is still to be designed.
4. The two Compose examples.

To check by hand: `localhost`, a LAN IP, a domain through a proxy, a proxy that changes `Host` (refused, with the message), a portal session that ends while Cove is open, and `mise run dev` through Vite's proxy.
