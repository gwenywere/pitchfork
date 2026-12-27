#!/usr/bin/env python3
"""Make a playlist on your Spotify account from a list downloaded from
https://gwenywere.github.io/pitchfork/ ("Download Spotify playlist").

The file already names the songs (its Track URI column), so nothing is
searched: the script creates the playlist and adds them.

You need your own Spotify app, once:
  1. At https://developer.spotify.com/dashboard create an app (Web API) and add
     http://127.0.0.1:8888/callback as a Redirect URI.
  2. pip install spotipy
  3. Give the script the app's Client ID and Client Secret (its Settings page):
       export SPOTIPY_CLIENT_ID=...
       export SPOTIPY_CLIENT_SECRET=...
       export SPOTIPY_REDIRECT_URI=http://127.0.0.1:8888/callback
     In Windows PowerShell: $env:SPOTIPY_CLIENT_ID = "..." and so on.

Then:
  python spotify_playlist.py pitchfork-score-9-10_1996-1999.csv
  python spotify_playlist.py my-list.csv --name "Pitchfork 10s" --public

The first time, a browser opens to log in to Spotify. Where no browser can open
(WSL, a server), add --paste: the script prints the login link, and you paste
back the address the browser ends up on, even if that page doesn't load. The
login is kept in .spotify_playlist_cache in the folder you run it from.

The playlist is private unless you add --public, and is named after the file
("pitchfork-score-9-10 · 1996-1999") unless you give --name.
"""
from __future__ import annotations

import argparse
import csv
import os
import sys
from pathlib import Path

SCOPE = "playlist-modify-private playlist-modify-public"
PER_CALL = 100   # the most songs Spotify adds in one request


def read_songs(path: Path) -> list[str]:
    """The file's Spotify track URIs, in order, each once."""
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = csv.DictReader(f)
        if "Track URI" not in (rows.fieldnames or []):
            sys.exit(f"{path.name} has no Track URI column: use the file the page's Spotify button downloads.")
        uris = [(r.get("Track URI") or "").strip() for r in rows]
    return list(dict.fromkeys(u for u in uris if u.startswith("spotify:track:")))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("csv", type=Path, help="the list downloaded from the page")
    p.add_argument("--name", help="the playlist's name (default: the file's name)")
    p.add_argument("--public", action="store_true", help="make the playlist public (default: private)")
    p.add_argument("--paste", action="store_true",
                   help="don't open a browser: print the login link and paste back the address it leads to")
    a = p.parse_args()

    songs = read_songs(a.csv)
    if not songs:
        sys.exit(f"No songs in {a.csv.name}.")
    missing = [k for k in ("SPOTIPY_CLIENT_ID", "SPOTIPY_CLIENT_SECRET", "SPOTIPY_REDIRECT_URI") if not os.getenv(k)]
    if missing:
        sys.exit(f"Set {', '.join(missing)} first: see the top of this script (python {Path(__file__).name} -h).")
    try:
        import spotipy
        from spotipy.oauth2 import SpotifyOAuth
    except ImportError:
        sys.exit("This script needs spotipy: pip install spotipy")

    sp = spotipy.Spotify(auth_manager=SpotifyOAuth(scope=SCOPE, cache_path=".spotify_playlist_cache",
                                                   open_browser=not a.paste))
    name = a.name or a.csv.stem.replace("_", " · ")
    playlist = sp.current_user_playlist_create(name, public=a.public)
    for i in range(0, len(songs), PER_CALL):
        sp.playlist_add_items(playlist["id"], songs[i:i + PER_CALL])
    print(f"Added {len(songs)} songs to '{name}': {playlist['external_urls']['spotify']}")


if __name__ == "__main__":
    main()
