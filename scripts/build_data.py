#!/usr/bin/env python3
"""Build the page's data files from the Pitchfork dataset in ../pitchfork.

  data/story.json    aggregates for the charts (small, loads first)
  data/reviews.json  every review, compact, for the explorer
  data/spotify.json  one Spotify song per review (the album's most popular one),
                     row by row with reviews.json; loaded only for the CSV download

Inputs (the latest file of each kind, by the date in its name):
  ../pitchfork/data/fork_data_<date>.tsv           every review, including the
                                                   'wayback__' rows recovered from
                                                   the Internet Archive
  ../pitchfork/data/fork_data_prepared_<date>.tsv  genres filled in from Last.fm
  ../pitchfork/data/wayback_reviews.json           what is known about the dates of
                                                   the recovered reviews
  ../pitchfork/spotify_match_cache.json            Spotify matches made by fork_playlist.py
  ../pitchfork/wayback_covers.json + wayback_covers/  covers of the recovered reviews
                                                   (fork_wayback.py covers); copied to
                                                   img/covers/ as small WebP files
  scripts/espana.json                              hand-checked list of Spanish artists

Usage:  python scripts/build_data.py [--pitchfork ../pitchfork]
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import unicodedata
import time
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

SITE = Path(__file__).resolve().parents[1]
ERA = "1996–99"
RECENT = "2020–26"
MID = "2005–09"
HISP = {"MX", "AR", "CO", "CL", "PE", "VE", "CU", "DO", "PR", "UY", "EC", "BO", "PY", "CR", "GT", "HN", "NI", "PA", "SV"}
MIN_CRITIC = 100          # new-album reviews a critic needs to appear in the critics chart
GENRES = {                # dataset name -> page name, in the page's order
    "Rock": "Rock", "Electronic": "Electrónica", "Rap": "Rap", "Pop/R&B": "Pop/R&B",
    "Experimental": "Experimental", "Folk/Country": "Folk/Country", "Metal": "Metal",
    "Jazz": "Jazz", "Global": "Global", "Untagged": "Sin etiqueta",
}
PF_URL = "https://pitchfork.com/reviews/albums/"
PF_IMG = re.compile(r"^https://media\.pitchfork\.com/photos/([0-9a-f]{24})/(1:1|master|16:9)/[^/]+/([^/]+)$")
WB = "https://web.archive.org/web/"
COVERS = SITE / "img" / "covers"


def latest(folder: Path, pattern: str, skip: str | None = None) -> Path:
    files = sorted(p for p in folder.glob(pattern) if not (skip and skip in p.name))
    if not files:
        raise SystemExit(f"no {pattern} in {folder}")
    return files[-1]


def r1(x):
    return None if x is None or pd.isna(x) else round(float(x), 2)


def load(pf: Path) -> tuple[pd.DataFrame, dict]:
    raw = latest(pf / "data", "fork_data_2*.tsv")
    prep = latest(pf / "data", "fork_data_prepared_*.tsv")
    print(f"reviews: {raw.name}\ngenres:  {prep.name}")
    df = pd.read_csv(raw, sep="\t", low_memory=False)
    pr = pd.read_csv(prep, sep="\t", low_memory=False)
    side_path = pf / "data" / "wayback_reviews.json"
    side = {r["id"]: r for r in json.loads(side_path.read_text())} if side_path.exists() else {}

    df["id"] = df["id"].astype(str)
    df["archive"] = df["id"].str.startswith("wayback__")
    for c in ("bnm", "bnr", "is_new_release", "is_reissue"):
        df[c] = df[c].astype(str).str.lower().eq("true")

    # Genre: the prepared file's (Last.fm-filled) by id, then by album, then the raw one.
    tagged = pr[pr["genre"].notna() & (pr["genre"] != "Untagged")]
    by_id = dict(zip(pr["id"].astype(str), pr["genre"]))
    by_key = dict(zip(tagged["_key"], tagged["genre"]))
    df["genre"] = [
        by_id.get(i) if isinstance(by_id.get(i), str) and by_id.get(i) != "Untagged"
        else g if isinstance(g, str) and g != "Untagged"
        else by_key.get(k, "Untagged")
        for i, g, k in zip(df["id"], df["genre"], df["_key"])
    ]
    df.loc[~df["genre"].isin(GENRES), "genre"] = "Untagged"

    # One spelling per critic ("Matt LeMay" / "Matt Lemay").
    rv = df["reviewer"].fillna("").astype(str).str.strip()
    norm = rv.str.lower().str.replace(r"[^a-z]", "", regex=True)
    spelling = rv.groupby(norm).agg(lambda s: s.value_counts().index[0])
    df["reviewer"] = norm.map(spelling).where(rv != "", None)

    # Recovered reviews: dates from the sidecar; country from the same artist's other reviews.
    df["published_before"] = df["id"].map(lambda i: (side.get(i) or {}).get("published_before"))
    df["date_precision"] = df["id"].map(lambda i: (side.get(i) or {}).get("date_precision"))
    known = df[~df["archive"] & df["country"].notna()]
    artist_country = known.groupby(known["artist"].str.lower())["country"].agg(
        lambda s: s.value_counts().index[0] if s.nunique() == 1 else None)
    miss = df["archive"] & df["country"].isna()
    df.loc[miss, "country"] = df.loc[miss, "artist"].str.lower().map(artist_country)
    df.loc[df["country"] == "Unknown", "country"] = None

    # Spain: country ES, corrected by hand (scripts/espana.json).
    es = json.loads((SITE / "scripts" / "espana.json").read_text())
    out = set(es["exclude"]) | set(es["unverified"])
    df["spain"] = ((df["country"] == "ES") & ~df["artist"].isin(out)) | df["artist"].isin(es["include"])
    df.loc[(df["country"] == "ES") & ~df["spain"], "country"] = None
    df.loc[df["spain"], "country"] = "ES"

    # Period for the time series: one bucket for everything published before 2000
    # (the dataset's 1999 reviews plus the recovered pages first archived by 1999);
    # single years from 2000 on, from the dataset only (recovered pages first archived in
    # 2000 could be from any year 1996-2000).
    def period(row):
        if not row.archive:
            return ERA if row.review_year <= 1999 else str(int(row.review_year))
        ry, pb = row.review_year, row.published_before
        if (pd.notna(ry) and ry <= 1999) or (isinstance(pb, str) and pb <= "1999-12-31"):
            return ERA
        return None
    df["period"] = [period(r) for r in df.itertuples()]
    # New albums only: re-reviews of old records (Sunday Reviews, reissues) are scored
    # differently. Recovered reviews count unless MusicBrainz shows a much older release.
    df["new_album"] = np.where(df["archive"], ~df["is_reissue"], df["is_new_release"] & ~df["bnr"])
    return df, {"raw": raw.name, "prepared": prep.name, "spain": es}


def stats(s: pd.Series) -> dict:
    return {
        "n": int(s.size), "mean": r1(s.mean()), "median": r1(s.median()), "sd": r1(s.std()),
        "p10": r1(s.quantile(.1)), "p25": r1(s.quantile(.25)),
        "p75": r1(s.quantile(.75)), "p90": r1(s.quantile(.9)),
        "ge9": r1(100 * (s >= 9).mean()), "lt5": r1(100 * (s < 5).mean()),
        "n_ge9": int((s >= 9).sum()), "n_lt5": int((s < 5).sum()),
    }


def build_story(df: pd.DataFrame, meta: dict) -> dict:
    base = df[df["period"].notna() & df["new_album"]].copy()
    periods = [ERA] + sorted(p for p in base["period"].unique() if p != ERA)
    years = [int(p) for p in periods[1:]]
    era_of = lambda p: ERA if p == ERA else MID if 2005 <= int(p) <= 2009 else RECENT if int(p) >= 2020 else None
    base["era"] = base["period"].map(era_of)

    by_period = [{"period": p, **stats(base.loc[base["period"] == p, "score"])} for p in periods]
    eras = {e: stats(base.loc[base["era"] == e, "score"]) for e in (ERA, MID, RECENT)}
    hist = {}
    for e in (ERA, MID, RECENT):
        s = base.loc[base["era"] == e, "score"]
        b = np.minimum((s * 2).astype(int), 19)
        hist[e] = [r1(100 * (b == i).mean()) for i in range(20)]

    # Critics: average distance from the mean score of the same period.
    base["dev"] = base["score"] - base.groupby("period")["score"].transform("mean")
    yr = base["period"].map(lambda p: 1996 if p == ERA else int(p))
    crit = (base.assign(yr=yr).dropna(subset=["reviewer"]).groupby("reviewer")
            .agg(n=("score", "size"), dev=("dev", "mean"), mean=("score", "mean"),
                 first=("yr", "min"), last=("yr", "max"), ge9=("score", lambda s: int((s >= 9).sum())),
                 lt5=("score", lambda s: int((s < 5).sum()))))
    crit = crit[crit["n"] >= MIN_CRITIC].sort_values("dev")
    critics = [{"name": n, "n": int(r["n"]), "dev": r1(r["dev"]), "mean": r1(r["mean"]),
                "first": int(r["first"]), "last": int(r["last"]), "ge9": int(r["ge9"]), "lt5": int(r["lt5"])}
               for n, r in crit.iterrows()]

    # Genres: share of the new albums with a genre, per period.
    tagged = base[base["genre"] != "Untagged"]
    share = (tagged.groupby(["period", "genre"]).size() / tagged.groupby("period").size() * 100)
    genres = [{"genre": GENRES[g], "share": [r1(share.get((p, g), 0.0)) for p in periods]}
              for g in GENRES if g != "Untagged"]

    # Artists from Spain and Spanish-speaking Latin America, every review, dataset years.
    # (By the artist's country: the dataset's language field is guessed from the country
    # and wrong for many artists, so it is not used.)
    ds = df[~df["archive"]]
    years_all = list(range(1999, int(ds["review_year"].max()) + 1))
    hisp = ds[ds["country"].isin(HISP)]
    lang = [{"year": y, "spain": int(((ds["review_year"] == y) & ds["spain"]).sum()),
             "other": int((hisp["review_year"] == y).sum())} for y in years_all]
    spa_by_country = hisp["country"].value_counts().to_dict()
    sp = df[df["spain"]].sort_values(["score", "review_date"], ascending=[False, True])
    spain = [{"artist": txt(r.artist), "album": txt(r.album), "score": r1(r.score),
              "year": None if pd.isna(r.review_year) else int(r.review_year),
              "before": r.published_before if r.archive else None,
              "bnm": bool(r.bnm), "genre": GENRES[r.genre], "lang": r.language if isinstance(r.language, str) else None,
              "url": r.pitchfork_url, "img": img_url(r.image, r.archive)}
             for r in sp.itertuples()]
    ctry = ds["country"].where(ds["country"].notna(), None)
    counts = ctry[~ctry.isin(["US", "GB"]) & ctry.notna()].value_counts()
    countries = [{"code": c, "n": int(n)} for c, n in counts.items()]

    rec = df[df["archive"]]
    return {
        "built": date.today().isoformat(),
        "sources": {k: meta[k] for k in ("raw", "prepared")},
        "last_review": ds["review_date"].max(),
        "totals": {
            "reviews": int(len(df)), "dataset": int((~df["archive"]).sum()),
            "recovered": int(len(rec)), "recovered_era": int((rec["period"] == ERA).sum()),
            "recovered_later": int(rec["period"].isna().sum()),
            "new_albums_in_series": int(len(base)), "critics": len(critics),
            "us": int((ds["country"] == "US").sum()), "gb": int((ds["country"] == "GB").sum()),
            "with_country": int(ds["country"].notna().sum()),
        },
        "periods": periods, "years": years,
        "by_period": by_period, "eras": eras, "hist": hist,
        "critics": critics, "min_critic": MIN_CRITIC,
        "genres": genres,
        "lang": lang, "spa_by_country": spa_by_country, "spain": spain,
        "spain_artists": int(df.loc[df["spain"], "artist"].nunique()),
        "countries": countries,
    }


def txt(v):
    return v if isinstance(v, str) else ""


def clean(o):
    """NaN -> None everywhere, so the JSON stays valid."""
    if isinstance(o, float) and o != o:
        return None
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    return o


def attach_covers(df: pd.DataFrame, pf: Path) -> pd.DataFrame:
    """Recovered reviews' covers, from fork_wayback.py covers: a Deezer or iTunes link,
    or the site's own copy of a downloaded one ('@<path>' for img/covers/<path>.webp:
    the Archive is far too slow to serve a page of covers). A cover not looked for yet
    keeps its Archive link; one found nowhere gets no image."""
    idx_path = pf / "wayback_covers.json"
    idx = json.loads(idx_path.read_text()) if idx_path.exists() else {}
    if not idx:
        return df
    from PIL import Image

    keep, made, none, pending, linked = set(), 0, 0, 0, 0
    images = df["image"].astype(object).copy()
    for i in df.index[df["archive"]]:
        m = re.search(r"record-reviews/images/(.+)$", str(df.at[i, "image"]), re.I)
        rel = re.sub(r"[^A-Za-z0-9._/-]", "_", m[1]) if m else None   # as fork_wayback.cover_rel
        e = idx.get(rel) if rel and ".." not in rel.split("/") else None
        if e is None or (e.get("file") and not (pf / e["file"]).exists()):
            pending += 1
            continue
        if e.get("url"):
            images[i] = e["url"]
            linked += 1
            continue
        if not e.get("file"):
            if "source" in e:        # looked for everywhere
                images[i] = None
                none += 1
            else:                    # not on Deezer or iTunes; the Archive not tried yet
                pending += 1
            continue
        stem = Path(rel).with_suffix("").as_posix()
        src, out = pf / e["file"], COVERS / f"{stem}.webp"
        if not out.exists() or out.stat().st_mtime < src.stat().st_mtime:
            try:
                with Image.open(src) as im:
                    rgba = im.convert("RGBA")
            except OSError as e:     # a cut-off download: keep the Archive link
                print(f"  cover not readable, skipped: {src} ({e})")
                pending += 1
                continue
            rgba.thumbnail((300, 300), Image.LANCZOS)
            flat = Image.new("RGB", rgba.size, "white")
            flat.paste(rgba, mask=rgba.getchannel("A"))
            out.parent.mkdir(parents=True, exist_ok=True)
            flat.save(out, "WEBP", quality=82, method=6)
            made += 1
        keep.add(out)
        images[i] = "@" + stem
    for f in COVERS.rglob("*.webp"):          # covers no review uses any more
        if f not in keep:
            f.unlink()
    print(f"Covers of recovered reviews: {linked:,} linked (Deezer, iTunes), {len(keep):,} copied to the site "
          f"({made:,} made now), {none} none, {pending} still linked to the Archive")
    df = df.copy()
    df["image"] = images
    return df


def img_url(u, archive):
    if isinstance(u, str) and u.startswith("@"):
        return f"img/covers/{u[1:]}.webp"
    return u if isinstance(u, str) and "/photos/undefined/" not in u else None


def compact_img(u, archive):
    if not isinstance(u, str) or "/photos/undefined/" in u:
        return None
    if archive:
        if u.startswith("@"):                # the site's copy: img/covers/<path>.webp
            return u
        return u[len(WB):] if u.startswith(WB) else u
    m = PF_IMG.match(u)
    return f"{m[1]}|{m[2]}|{m[3]}" if m else u


def compact_url(u, archive):
    if not isinstance(u, str):
        return None
    if archive:
        return u[len(WB):] if u.startswith(WB) else u
    return u[len(PF_URL):-1] if u.startswith(PF_URL) and u.endswith("/") and u.count("/") == 6 else u


def build_reviews(df: pd.DataFrame) -> dict:
    df = df.sort_values(["score", "review_date"], ascending=[False, False])
    genres = list(GENRES.values())
    gidx = {g: i for i, g in enumerate(GENRES)}
    reviewers = sorted(df["reviewer"].dropna().unique(), key=str.lower)
    ridx = {r: i for i, r in enumerate(reviewers)}
    rows = []
    for r in df.itertuples():
        flags = (1 * r.bnm | 2 * r.bnr | 4 * bool(r.new_album) | 8 * r.is_reissue | 16 * r.archive
                 | 32 * (r.language == "spa") | 64 * r.spain)
        if r.archive:
            # '<YYYY-MM' published before that month; '~YYYY-MM' seen as recent then
            d = ("~" + r.review_date[:7]) if r.date_precision == "month" and isinstance(r.review_date, str) \
                else ("<" + r.published_before[:7]) if isinstance(r.published_before, str) else None
            y = None if pd.isna(r.review_year) else int(r.review_year)
        else:
            d, y = r.review_date, int(r.review_year)
        rows.append([
            txt(r.artist), txt(r.album), round(float(r.score), 1), d, y,
            None if pd.isna(r.release_year) else int(r.release_year),
            gidx[r.genre], ridx.get(r.reviewer), int(flags),
            r.country if isinstance(r.country, str) else None,
            compact_url(r.pitchfork_url, r.archive), compact_img(r.image, r.archive),
        ])
    return {"cols": ["artist", "album", "score", "date", "year", "release", "genre", "reviewer",
                     "flags", "country", "url", "img"],
            "flags": {"bnm": 1, "bnr": 2, "new": 4, "reissue": 8, "archive": 16, "spa": 32, "spain": 64},
            "hisp": sorted(HISP),
            "genres": genres, "reviewers": reviewers, "rows": rows}


_LETTERS = str.maketrans({"ø": "o", "æ": "ae", "œ": "oe", "đ": "d", "ł": "l", "þ": "th", "ð": "d", "ı": "i"})


def _fold(s: str) -> str:
    """Lowercase without accents: 'Björk' -> 'bjork'."""
    s = unicodedata.normalize("NFKD", (s or "").casefold().translate(_LETTERS))
    return "".join(c for c in s if not unicodedata.combining(c))


def _norm(s: str) -> str:
    """fork_playlist.py's normalisation: no case, accents, spaces, punctuation or
    bracketed extras, '&' or ' + ' read as 'and'; letters of other scripts stay, so two
    Japanese names don't both become ''."""
    f = re.sub(r"\s\+\s", " and ", _fold(s).replace("&", " and "))
    t = re.sub(r"[\W_]+", "", re.sub(r"\[.*?\]|\(.*?\)", " ", f))
    return t or re.sub(r"[\W_]+", "", f) or f.strip()


def _artist(s: str) -> str:
    return _norm(re.sub(r"^the\s+", "", _fold(s).strip()))


def _mangled(s: str) -> str:
    """The name as a source that lost its accented letters spells it ('Bjrk',
    "Sinad O'Connor"), when those are the only non-ASCII letters: not for
    'DNA修复音乐', which isn't DNA."""
    if not all(ord(c) < 128 or "LATIN" in unicodedata.name(c, "") for c in s or "" if c.isalpha()):
        return ""
    k = re.sub(r"[^a-z0-9]+", "", re.sub(r"^the\s+", "", (s or "").lower().strip()))
    return k if len(k) >= 4 else ""


def _whole(s: str) -> set[str]:
    return {_artist(s), _mangled(s)} - {""}


def _parts(s: str) -> set[str]:
    """Each name of a credit: 'Bobby Kapp & Matthew Shipp'."""
    parts = re.split(r",|/|&|\band\b|\bwith\b|\bfeat\.?|\bx\b", s or "", flags=re.I)
    return {_artist(x) for x in parts if len(_artist(x)) >= 4}


def _names(s: str) -> set[str]:
    """A credit and each of its names."""
    return _whole(s) | _parts(s)


def _acts(s: str) -> set[str]:
    """The acts of a credit split only where they surely part: 'Damon & Naomi,
    Kurihara' is Damon & Naomi and Kurihara."""
    return {_artist(x) for x in re.split(r",|;|\s/\s", s or "")} - {""}


def _various(pf: str) -> bool:
    return (pf or "").strip().lower() == "various artists"


def same_artist(pf: str, sp: str) -> bool:
    """Spotify's artist is Pitchfork's, or they share a name of a credit like
    'Ives Ensemble, Morton Feldman' or 'Bobby Kapp & Matthew Shipp'.
    Compilations never count: 'Various Artists' on Spotify is any other
    compilation."""
    return not _various(pf) and bool(_names(pf) & _names(sp))


def own_name(pf: str, sp: str) -> bool:
    """Spotify credits Pitchfork's artist under their own name, not with a
    partner: the same name, or one of the names of Pitchfork's credit ('Talib
    Kweli' for 'Talib Kweli & Hi-Tek'), the same names joined another way
    ('Trent Reznor and Atticus Ross'), or the artist and their band ('Elvis
    Costello & The Attractions'). Not 'Iran & Rangel' for Iran, 'Kitty, Daisy &
    Lewis' for Kitty or 'Kool & The Gang feat. Lauryn Hill' for Lauryn Hill.
    fork_playlist.py's find_album uses the same rule."""
    if _various(pf):
        return False
    if _whole(sp) & (_names(pf) | _acts(pf)):
        return True
    if len(_parts(sp)) >= 2 and _parts(sp) == _parts(pf):
        return True
    band = re.match(r"(.+?)\s*(?:&|\+|\band\b)\s*(?:the|his|her)\s", _fold(sp) + " ")
    return bool(band) and bool(_whole(band.group(1)) & _whole(pf))


_EDITION = re.compile(r"\s[-–—]\s[^-–—]*\b(remaster\w*|deluxe|edition|expanded|anniversary|version|reissue|"
                      r"bonus|mono|stereo|ep|single|legacy|special|collector\w*)\b[^-–—]*$|\s+e\.?p\.?$", re.I)


def _title(s: str) -> str:
    return _norm(_EDITION.sub("", s or ""))


def _main(s: str) -> str:
    """A title without its subtitle: 'Imagine: Digitally Remastered and Remixed' -> 'imagine'."""
    main = re.split(r":\s|\s/\s?|/\s|\s[-–—]\s", s or "", maxsplit=1)[0]
    return _title(main) if len(_norm(main)) >= 3 else ""


def same_title(a: str, b: str) -> bool:
    """The same album but for edition labels, brackets or a subtitle, or a
    close title: 'Let's Have a Dream -1974 One Step Festival' for 'Let's Have
    a Dream (1974 One Step Festival)'. fork_playlist.py has the same rule."""
    ta, tb = _title(a), _title(b)
    short, long_ = sorted((ta, tb), key=len)
    return (ta == tb or bool(_main(a)) and _main(a) in (tb, _main(b)) or bool(_main(b)) and _main(b) == ta
            or len(short) >= 8 and long_.startswith(short)
            or difflib.SequenceMatcher(None, ta, tb).ratio() >= 0.75)


_ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8", "ix": "9", "x": "10"}
_OTHER_VERSION = re.compile(r"\b(remix\w*|live|demos?|instrumentals?|sampler|acoustic|unplugged|dub|episode)\b")


def _numbers(s: str) -> set:
    """The numbers in a title, outside brackets and edition labels: 'Vol. II' and 'Volume 2' both give {'2'}."""
    words = re.findall(r"\d+|[^\W\d_]+", re.sub(r"\[.*?\]|\(.*?\)", " ", _fold(_EDITION.sub("", s or ""))))
    return {str(int(w)) if w.isdecimal() else _ROMAN[w] for i, w in enumerate(words)
            if w.isdecimal() or w in _ROMAN and (w not in ("i", "v", "x") or i and words[i - 1] in
                                               ("vol", "volume", "pt", "part", "act", "chapter", "book"))}


def same_album(artist: str, pf: str, sp: str) -> bool:
    """Spotify's album is the one reviewed, though titled a little differently:
    'Imagine' for 'Imagine: Digitally Remastered and Remixed', 'Ghost' for 'Ghost
    EP', or the first album of a joint review. Stricter than same_title, as the
    page links to it: not the next volume, a remix or live album, nor two
    albums that only share the part before the subtitle."""
    first = re.split(r"\s/\s?|/\s", pf or "")[0]
    for a in dict.fromkeys((pf, first)):
        ta, tb, ma, mb = _title(a), _title(sp), _main(a), _main(sp)
        if not ta or not tb or _numbers(a) != _numbers(sp):
            continue
        if set(_OTHER_VERSION.findall(_fold(sp))) - set(_OTHER_VERSION.findall(_fold(a))):
            continue
        if ta == tb:
            return True
        # one title is the other plus a subtitle; not for 'The Isley Brothers: The RCA Victor Masters'
        if (ma == tb or mb == ta) and _artist(artist) != _artist(a if mb == ta else sp):
            return True
        if min(len(ta), len(tb)) >= 8 and difflib.SequenceMatcher(None, ta, tb).ratio() >= 0.9:
            return True
    return False


def build_spotify(reviews: dict, cache_path: Path) -> tuple[dict, dict]:
    """The song each review's album contributes to a playlist: its most popular
    track on Spotify. A match is 'exact' when Spotify has the same artist and
    album title, 'fuzzy' when only the artist agrees (another edition or a
    compilation); matches by a different artist are dropped, and so is
    another album credited to the artist with a partner.

    Also returns {(artist, album): Spotify album id}, for the cards' links: exact
    matches and those same_album accepts; other fuzzy ones are different albums."""
    cache = {}
    for attempt in range(5):           # fork_playlist.py may be rewriting the file right now
        try:
            cache = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
            break
        except json.JSONDecodeError:
            time.sleep(2)
    else:
        raise SystemExit(f"{cache_path} is not valid JSON")
    rows, n_exact, n_fuzzy, albums = [], 0, 0, {}
    for r in reviews["rows"]:
        e = cache.get(f"{r[0]}::{r[1]}")
        m = (e or {}).get("match")
        tracks = [t for t in (e or {}).get("tracks") or [] if t.get("id")]
        if not m or not tracks:
            rows.append(None)
            continue
        same = same_artist(r[0], m.get("artist"))
        exact = m.get("confidence") == "exact" or (same and _artist(m.get("name")) == _artist(r[1]))
        # another album: by the artist under their own name; one with a partner
        # ('Iran & Rangel' for Iran) only if it is this album in another edition
        if not exact and not (own_name(r[0], m.get("artist")) or same and same_title(m.get("name"), r[1])):
            rows.append(None)
            continue
        t = max(tracks, key=lambda t: t.get("popularity") or 0)
        if m.get("id") and (exact or same and same_album(r[0], r[1], m.get("name"))):
            albums[(r[0], r[1])] = m["id"]
        n_exact += exact
        n_fuzzy += not exact
        rows.append([t["id"], t["name"], m.get("name"), m.get("artist"), t.get("popularity"), int(exact)])
    print(f"  Spotify: {n_exact:,} exact + {n_fuzzy:,} same-artist matches of {len(rows):,} reviews "
          f"({len(cache):,} albums looked up)")
    return {"cols": ["track_id", "track", "album", "artist", "popularity", "exact"], "rows": rows}, albums


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--pitchfork", default=str(SITE.parent / "pitchfork"))
    a = p.parse_args()
    df, meta = load(Path(a.pitchfork))
    df = attach_covers(df, Path(a.pitchfork))
    story = build_story(df, meta)
    reviews = build_reviews(df)
    spotify, albums = build_spotify(reviews, Path(a.pitchfork) / "spotify_match_cache.json")
    reviews["cols"].append("spotify")
    for r in reviews["rows"]:
        r.append(albums.get((r[0], r[1])))
    for s in story["spain"]:
        s["spotify"] = albums.get((s["artist"], s["album"]))
    for name, obj in (("story.json", story), ("reviews.json", reviews), ("spotify.json", spotify)):
        (SITE / "data" / name).write_text(
            json.dumps(clean(obj), ensure_ascii=False, separators=(",", ":"), allow_nan=False))
    t = story["totals"]
    print(f"{t['reviews']:,} reviews ({t['recovered']:,} recovered: {t['recovered_era']:,} before 2000, "
          f"{t['recovered_later']:,} undated), {t['new_albums_in_series']:,} new albums in the series")
    for f in ("story.json", "reviews.json", "spotify.json"):
        print(f"  data/{f}: {(SITE / 'data' / f).stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
