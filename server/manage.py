"""Local operator commands for an installation with restricted enrollment."""

import argparse
import getpass
import secrets
import sqlite3

from pydantic import ValidationError

from . import store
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


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    create = commands.add_parser(
        "create-user", help="Create a local account without opening registration"
    )
    create.add_argument("username")
    args = parser.parse_args(argv)
    try:
        if args.action == "create-user":
            credentials = _credentials(args.username)
            store.initialize()
            provision(credentials)
            print("Account created.")
    except (OSError, ValueError, sqlite3.Error) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
