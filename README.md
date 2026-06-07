# Gold Jacket 2026 Scorekeeper

For shared live scoring, run the connected server from this folder:

```sh
node server.js
```

Then open the local or network URL printed in the terminal, for example:

```text
http://127.0.0.1:8766
http://YOUR-COMPUTER-IP:8766
```

Phones on the same Wi-Fi can use the network URL. All devices share the same tournament state through `data/tournament-state.json`.

You can still open `index.html` directly, but that mode saves only on the current device.

Use **Export** and **Import** to move or back up tournament data.

Admin actions such as **Import** and **Reset** require this code:

```text
GJ2026
```

## Public internet access

Players on cellular data or different Wi-Fi networks need a public HTTPS host. The app is ready for that:

- `package.json` starts the Node server with `npm start`.
- `server.js` binds to Render/Fly/Railway-style `PORT` automatically.
- `/api/health` is available for host health checks.
- `DATA_DIR` can point to a persistent disk folder.
- `render.yaml` includes a Render-style web service with a persistent disk at `/var/data`.
- `Dockerfile` can be used by any Docker host.

For a hosted deployment, use a persistent disk or database. Otherwise, scores can disappear when a host restarts.

### Simple Render-style setup

1. Put the contents of this folder in a GitHub repo.
2. Create a new web service from the repo.
3. Use:
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/api/health`
4. Add a persistent disk and set:
   - Mount path: `/var/data`
   - Environment variable: `DATA_DIR=/var/data`
5. Share the public `https://...` URL with players.

Every phone that opens the same public URL contributes to the same live tournament state.
