# Server health and disaster recovery

A portable project backup restores in a browser. The server tools below protect the whole installation, including accounts and sharing. They require local access to the volume. Treat the snapshot as confidential, encrypt it at rest outside the web root and restrict access to trusted administrators.

## Monitor service health

- Use `GET /api/health` for process liveness. Use `GET /api/ready` for traffic routing. A 503 means the scheduler stopped, the project database could not be queried or the disk reserve was reached. Check the service logs, available disk space and volume permissions.
- Set `TWINSPACE_DISK_RESERVE_MB` in MiB to protect working space. Zero disables the guard. Builds can still exhaust space after admission. Monitor the volume and size the reserve for the site's workloads. A 507 response at upload or retry means the server cannot accept that job.
- Run exactly one scheduler on a local volume that supports SQLite locking. TwinSpace takes an exclusive lease on `.scheduler.db` while running. An operating-system process exit releases the lease. Check for another server before troubleshooting a locked volume. Leave the lock file intact.

## Take a consistent snapshot

Stop the server and any administrative writers. Use the same Python environment and data path as the stopped installation. The example below assumes a native installation with an existing backup parent directory. Choose a fresh backup name every time.

```sh
export TWINSPACE_DATA=/srv/twinspace/data
python -m server.manage check
python -m server.manage backup /mnt/protected/mill.tsbackup
python -m server.manage verify /mnt/protected/mill.tsbackup
```

On Compose, first run `docker compose stop studio`. Use `docker compose run --rm --no-deps -v /mnt/protected:/backup studio python -m server.manage backup /backup/mill.tsbackup`. Run the same command with `verify` in place of `backup`. The container runs as UID 10001 and needs write access to the backup parent. Start the original service with `docker compose start studio` after verification.

The output is a directory containing a consistent SQLite copy, normalized images, thumbnails, completed GLB and PLY files and a manifest with SHA-256 checksums. It excludes scratch files and depth model weights. Keep the server version, environment settings and model artifacts separately. Checksum validation detects corruption. It does not authenticate the creator. Do not open untrusted server snapshots.

## Rehearse a restore

Choose a new directory on the recovery host and leave the source volume intact. The destination's parent must exist and be writable. The restore command verifies the source, copies only the expected files, checks them again, then publishes the new directory. It refuses any existing destination.

```sh
python -m server.manage restore /mnt/protected/mill.tsbackup /srv/twinspace/recovered
export TWINSPACE_DATA=/srv/twinspace/recovered
python -m server.manage check
```

For a container restore, mount an empty recovery parent and the backup read-only. Use a new directory inside the recovery parent. Keep the original named volume for rollback.

```sh
docker compose run --rm --no-deps \
  -v /mnt/protected:/backup:ro -v /srv/twinspace:/recovery \
  studio python -m server.manage restore /backup/mill.tsbackup /recovery/recovered
```

Point a separate test installation at the recovered directory and its model cache. Verify a project, its owner, the project team, a known measurement and the latest sensor timestamp. Signed-in sessions and sensor keys are revoked on restoration. Named users sign in again and owners issue fresh device keys. Existing guest session records remain to preserve access while the corresponding cookie is valid. Prefer named accounts for durable ownership.

Review accounts, permissions and activity that may have changed since the snapshot before opening network access. Queued or interrupted jobs may restart at launch. Do not allow both copies to collect live data. Switch the service to the verified installation only after the checks pass.
