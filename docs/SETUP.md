# Setup and operation

These instructions cover the server edition. See [Public studio](BROWSER.md) for the browser-only version, its static hosting setup and its integration tests.

## Docker Compose

Use a current Docker Engine with the Compose v2 plugin. From the root of the checkout, run

```sh
docker compose up -d --build --wait
docker compose ps
```

Visit [localhost:3000](http://localhost:3000). The image builds the React studio, installs the locked Python dependencies, downloads and verifies the model, then runs as a non-root user with model downloads disabled. The first build needs access to Docker Hub, npm, PyPI and Hugging Face. The Compose service binds to localhost. Set `TWINSPACE_PORT` in the shell or a local `.env` to choose another port.

Start with at least two CPU cores, 8 GB of memory and 10 GB of free disk for the build, scratch space and first few projects. Storage grows with uploads. The Linux image targets x86-64 for the COLMAP wheels. On Apple Silicon the native setup below avoids x86 emulation.

The `twinspace-data` volume holds SQLite and the project files. `docker compose logs -f studio` shows startup and job errors. Stop with `docker compose down`. Keep the data volume when upgrading.

## Native installation

Use Python 3.12, [uv](https://docs.astral.sh/uv/) and Node.js 24 with npm. The examples below use the repository root as the working directory.

```sh
uv sync --locked --python 3.12
npm --prefix web ci
npm --prefix web run build
uv run --locked python -m server.reconstruction.depth
uv run --locked python -m uvicorn server.main:app --host 127.0.0.1 --port 3000
```

The health check at [localhost:3000/api/health](http://localhost:3000/api/health) should return a status of `ok`. Load the studio at [localhost:3000](http://localhost:3000). Build the frontend before starting the server so it can mount `web/dist`.

The model command verifies a cached file or downloads one pinned artifact. Native installations can also fetch it on the first build. To work offline, complete the setup online first, then set `TWINSPACE_OFFLINE=1` and launch the installed virtual environment's Python. For an isolated machine, copy the verified `depth-anything-v2-small.onnx` to its configured models directory in advance. See [model provenance](../THIRD_PARTY.md).

### Development

Run the API and Vite in separate terminals after installing dependencies.

```sh
uv run --locked python -m uvicorn server.main:app --host 127.0.0.1 --port 8765
```

```sh
npm --prefix web run dev
```

Use [localhost:5173](http://localhost:5173). Vite proxies the API to port 8765. Run only one API process per data directory. Stop the production server first if it uses the same directory.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `TWINSPACE_PORT` | `3000` | Host port in Compose. Native Uvicorn uses the `--port` flag. |
| `TWINSPACE_DATA` | `.data` | Database and projects. Compose uses `/data`. |
| `TWINSPACE_MODELS` | `<data>/models` | Model directory. The container uses `/opt/twinspace/models`. |
| `TWINSPACE_OFFLINE` | unset | Set to `1` to forbid model downloads. Enabled in the runtime image. |
| `TWINSPACE_THREADS` | `2` | CPU thread budget for supported numerical libraries per build. |
| `TWINSPACE_QUEUE_LIMIT` | `16` | Combined queued and running jobs across the instance. |
| `TWINSPACE_PROJECT_LIMIT` | `30` | Maximum number of projects per workspace. |
| `TWINSPACE_JOB_TIMEOUT` | `3600` | Maximum worker runtime in seconds. |

Use positive integers for resource limits. For native installations, set variables in the process environment before starting Uvicorn. Compose reads the variables exposed in [compose.yaml](../compose.yaml).

## Upgrade from 1.x

Stop the server and take a volume backup. Install both the new API and web build together. On startup SQLite creates the additional membership and activity tables without replacing existing projects. Projects remain private to their original owner until shared. Older clients cannot safely edit new area and equipment records. Reload open clients after updating. Use a pre-upgrade volume snapshot if rolling back.

## Hosting and privacy

- A single FastAPI process schedules one CPU reconstruction at a time. The server recovers interrupted jobs at startup. Running multiple worker processes or replicas against one volume can cause duplicate builds.
- The browser sends selected photos to the TwinSpace **server**. Running it locally keeps photos on that computer. A remote installation stores them on its host. The reconstruction worker does not send photos to an external inference API.
- The server stores normalized images up to 2048 pixels on the longest side, thumbnails, content fingerprints, a lens hint when present, derived geometry and user annotations. Image EXIF, including GPS, is stripped. People, signs, addresses and other sensitive content visible in the pixels remain visible. Exported textures can contain areas beyond the visible mesh.
- Sessions use an HTTP-only cookie with a 90-day lifetime. Guest projects are associated with that session. Clearing cookies or losing the session can make guest data inaccessible. Create an account first. Registration keeps the current guest projects. Signing into an existing account imports them. Passwords are hashed with Argon2. There is no email password reset.
- Only the owner and explicitly authorized team members can access the project, source photos and associated data. See [project roles and activity](OPERATIONS.md#share-on-a-self-hosted-installation). Deleting a twin removes its records, keys and sensor data and cleans up its files after any active build stops. Session expiry does not purge saved projects. Backups can retain deleted content. Define a retention policy before inviting users.
- For network access use TLS at a trusted reverse proxy. Forward the original host and scheme, trust forwarded headers only from the proxy, permit the chosen upload size with multipart overhead, and allow enough time to read uploads. Forward a valid Content-Length. Do not cache API responses. Never serve the data directory or database as public static files.
- Guest uploads and account registration are enabled. Before broad public access, add a gateway with access control, rate and storage limits, monitor disk space, and plan backups and abuse handling. The included setup targets a local machine or a trusted team. A static-only site cannot run the worker.
- Back up the entire data volume while the server is stopped. A portable project backup omits user access, device keys and activity and restores into the on-device edition. For a native install, copy the complete data folder including the database and projects. Protect backups like the originals. Restore the folder or volume before restarting. Test restores on a separate instance.

## Tests

Run after the native install. Integration tests use local weights and skip when they are unavailable. The browser suite uses a disposable workspace on port 8766 and the built studio. Its practice test performs a full reconstruction, which may take several minutes on a CPU.

```sh
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked pytest -q
npm --prefix web run format:check
npm --prefix web test
npm --prefix web run build
cd web
npx playwright install chromium
npm run e2e
```

If Chromium is already available at `/usr/bin/chromium`, the browser download is optional. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to select another local Chromium executable. Use `TWINSPACE_TEST_URL` only with a disposable test server. Browser tests create sample accounts, build projects and delete their own test projects.

## Rebuild the example scenes

The studio includes three original procedural models and 24 rendered views of the fictional Northline Works site for practice. No rendering packages are needed to use them. To regenerate them from source, install the optional examples group and run these commands from the repository root.

```sh
uv sync --locked --group examples
uv run --locked --group examples python -m scripts.samples.build foundry
uv run --locked --group examples python -m scripts.samples.views foundry --practice
uv run --locked --group examples python -m scripts.samples.build villa
uv run --locked --group examples python -m scripts.samples.views villa
uv run --locked --group examples python -m scripts.samples.build atrium
uv run --locked --group examples python -m scripts.samples.views atrium
uv run --locked --group examples python -m scripts.samples.index
npm --prefix web run format
npm --prefix web run build
```

The sample renderer uses Embree for ray tracing. The production worker reads only images when creating a reconstruction. It has no access to the sample model as an input to matching or fusion.

## Restrict access on an internal network

The on-device site does not use this API. The server defaults keep the personal installation workflow. For a shared server, restrict it to your network or identity gateway, set the following in the Compose environment and use a trusted HTTPS reverse proxy. Replace the example hostname with the host forwarded by your proxy. Retain the loopback name for the container health check.

```dotenv
TWINSPACE_ALLOW_REGISTRATION=0
TWINSPACE_ALLOW_GUEST_BUILDS=0
TWINSPACE_ALLOWED_HOSTS=studio.example.org,127.0.0.1
TWINSPACE_SECURE_COOKIES=1
TWINSPACE_SESSION_HOURS=12
```

A secure cookie requires HTTPS outside localhost. Set a lifetime of 1–8,760 hours. Newly issued cookies use this value. Existing sessions keep their original expiry. Sign out other browsers from **Manage account**. This revokes account sessions without changing device keys. Registration and build restrictions are independent. Restricting guest builds prevents new jobs and retries. It preserves existing guest data.

Create staff accounts locally with access to the server data volume. The commands prompt privately for a new password twice. Keep usernames unique ignoring case. With Docker use

```sh
docker compose exec studio python -m server.manage create-user building_ops
docker compose exec studio python -m server.manage reset-password building_ops
```

For a native install run the same Python commands with the installation's environment and data path. Verify identity through your organization before resetting a password. Resetting revokes all sessions for that account. Projects and shared access remain intact. The operator must already have access to the deployment. No administrator endpoint is exposed over HTTP.

See [Server health and disaster recovery](RECOVERY.md) for readiness, disk reserves, offline snapshots and restore drills.

### Large inspection registers

Allow up to 12 MiB for the JSON body of a project edit (PATCH /api/projects/{id}). An entire studio is checked and saved under one revision. Other JSON endpoints retain a 1 MiB limit. Apply matching limits in a reverse proxy, preserving the larger multipart limit on photo uploads. A server that accepts unusually large projects should also budget for a workspace response containing all accessible registers.
