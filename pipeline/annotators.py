"""Add people to the annotator list ahead of time, by email.

    python -m pipeline.annotators add their@email "Display Name" --inat their_login
    python -m pipeline.annotators list

`add` creates the person's sign-in account (already confirmed, so no invitation email is sent) and puts
them on the annotator list. They then open the page, enter that email, and sign in with the code it
emails them. Running `add` again for the same email updates the name and iNat login.

Uses the Supabase secret key from .env, like the intake and export scripts.
"""

import argparse
import sys

from .supa import Supabase


def find_user(users, email):
    """The auth user whose email matches, ignoring case and surrounding spaces, or None."""
    wanted = email.strip().lower()
    return next((u for u in users if (u.get("email") or "").strip().lower() == wanted), None)


def all_users(supa):
    users, page = [], 1
    while True:
        batch = supa.auth_admin("GET", "users", {"page": page, "per_page": 200}).get("users", [])
        users.extend(batch)
        if len(batch) < 200:
            return users
        page += 1


def add(supa, email, name, inat_login=None):
    user = find_user(all_users(supa), email)
    if user is None:
        user = supa.auth_admin("POST", "users", body={"email": email.strip(), "email_confirm": True})
    supa.upsert(
        "annotators",
        [{"user_id": user["id"], "display_name": name, "inat_login": inat_login}],
        on_conflict="user_id",
    )
    return user


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p_add = sub.add_parser("add", help="add or update an annotator")
    p_add.add_argument("email")
    p_add.add_argument("name", help="display name shown on the page and in exports")
    p_add.add_argument("--inat", help="their iNaturalist login")
    sub.add_parser("list", help="list annotators")
    args = parser.parse_args(argv)

    supa = Supabase()
    if args.command == "add":
        add(supa, args.email, args.name, args.inat)
        print(f"{args.name} can now sign in with {args.email.strip()}: they enter it on the page and get a code by email.")
        return 0

    emails = {u["id"]: u.get("email") for u in all_users(supa)}
    for a in supa.select_all("annotators", select="user_id,display_name,inat_login", order="display_name"):
        print(f"{a['display_name']}\t{a['inat_login'] or '-'}\t{emails.get(a['user_id'], '(no sign-in account)')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
