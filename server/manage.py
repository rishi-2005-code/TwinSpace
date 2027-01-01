"""Local operator commands for an installation with restricted enrollment."""

import argparse
import getpass
import json
import secrets
import sqlite3
from pathlib import Path

from pydantic import ValidationError

from . import inventory, snapshot, store
from .accounts import hasher
from .schemas import Credentials


def _credentials(username: str) -> Credentials:
    password = getpass.getpass("New password: ")
    if password != getpass.getpass("Confirm password: "):
        raise ValueError("Passwords did not match.")
    try:
        return Credentials(username=username, password=password)
    except ValidationError:
        raise ValueError(
            "Use a valid 3–32 character username and a 10–128 character password."
        ) from None


def provision(credentials: Credentials):
    encoded = hasher.hash(credentials.password)
    try:
        with store.connect(write=True) as db:
            db.execute(
                "INSERT INTO owners(id,username,password,created) VALUES (?,?,?,?)",
                (secrets.token_hex(16), credentials.username, encoded, store.now()),
            )
    except sqlite3.IntegrityError:
        raise ValueError("That username is already registered.") from None


def reset_password(credentials: Credentials):
    encoded = hasher.hash(credentials.password)
    with store.connect(write=True) as db:
        target = db.execute(
            "SELECT id FROM owners WHERE username=?", (credentials.username,)
        ).fetchone()
        if target is None:
            raise ValueError("Account does not exist.")
        db.execute("UPDATE owners SET password=? WHERE id=?", (encoded, target["id"]))
        db.execute("DELETE FROM sessions WHERE owner=?", (target["id"],))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    create = commands.add_parser(
        "create-user", help="Create a local account without opening registration"
    )
    create.add_argument("username")
    reset = commands.add_parser("reset-password", help="Set a new password and sign out all sessions")
    reset.add_argument("username")
    commands.add_parser("check", help="Check the stopped installation and report its file inventory")
    backup = commands.add_parser(
        "backup", help="Copy a stopped installation to a new protected directory"
    )
    backup.add_argument("target", type=Path)
    verify = commands.add_parser(
        "verify", help="Check a backup against its payload and project inventory"
    )
    verify.add_argument("source", type=Path)
    recover = commands.add_parser(
        "restore", help="Restore a verified snapshot to a fresh data directory"
    )
    recover.add_argument("source", type=Path)
    recover.add_argument("target", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.action == "check":
            with store.exclusive_installation():
                print(json.dumps(inventory.inspect(store.DATA)))
        elif args.action == "backup":
            print(json.dumps(snapshot.snapshot(args.target)))
        elif args.action == "verify":
            files = snapshot.verify(args.source)
            print(json.dumps({"verified": len(files)}))
        elif args.action == "restore":
            print(json.dumps(snapshot.restore(args.source, args.target)))
        elif args.action == "create-user":
            credentials = _credentials(args.username)
            store.initialize()
            provision(credentials)
            print("Account created.")
        elif args.action == "reset-password":
            reset_password(_credentials(args.username))
            print("Password changed and all sessions signed out.")
    except (OSError, ValueError, sqlite3.Error, RuntimeError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
