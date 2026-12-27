# ¿Se ha ablandado Pitchfork?

Página estática (GitHub Pages) con treinta años de notas de Pitchfork y un buscador de discos.
Se publica en https://gwenywere.github.io/pitchfork/ (inglés, la versión principal) y
https://gwenywere.github.io/pitchfork/es/ (español). La antigua dirección `/pitchfork/en/`
redirige a la principal, conservando la pestaña y los filtros del enlace.

- **¿Se ha ablandado?**: cómo han cambiado las notas de los discos nuevos desde 1996.
- **Pitchfork y España**: artistas de España y Latinoamérica, y todos los discos de artistas españoles.
- **Buscar discos**: filtros por nota, año, género, país y crítico; los filtros quedan en el
  enlace (`#explorar?min=9&hasta=1999`), y la lista se copia o se descarga como
  lista de Spotify (CSV con las columnas de Exportify, una canción por disco). El archivo
  se llama según los filtros (`pitchfork-nota-9-10_1996-1999_rap_bnm.csv`), y Soundiiz,
  TuneMyMusic, `fork_playlist.py --push` y `scripts/spotify_playlist.py` usan ese nombre para la
  playlist. `scripts/spotify_playlist.py` es para quien tenga su propia aplicación de Spotify:
  crea la lista en su cuenta a partir del CSV (instrucciones al principio del script).

## Dos idiomas

- `index.html` (inglés) y `es/index.html` (español) tienen la misma estructura y los mismos
  `id`: un cambio en una hay que hacerlo también en la otra.
- Los textos que escribe JavaScript van en pares `BG.tr('español', 'English')`. El idioma
  sale de `<html lang>`, y `<html data-root="../">` le dice a la versión española dónde está `data/`.
- Los nombres de los filtros en el enlace (`#explorar?min=9&genero=1`) son los mismos en los dos
  idiomas, y el enlace «English» / «Español» los conserva.
- `img/og.png` (inglés) e `img/og-es.png` (español) son las imágenes para compartir de cada versión.

## Datos

Los datos salen de la carpeta `../pitchfork`:

| Archivo | Qué es |
|---|---|
| `data/fork_data_<fecha>.tsv` | todas las reseñas, también las recuperadas del Internet Archive (filas `wayback__…`) |
| `data/fork_data_prepared_<fecha>.tsv` | lo mismo con los géneros completados con Last.fm (solo se usan los géneros) |
| `data/wayback_reviews.json` | lo que se sabe de la fecha de cada reseña recuperada |
| `spotify_match_cache.json` | las búsquedas en Spotify de `fork_playlist.py`: disco encontrado y sus canciones con su popularidad |
| `wayback_covers.json` y `wayback_covers/` | las portadas de las reseñas recuperadas (`fork_wayback.py covers`): un enlace a la del mismo disco en Deezer o iTunes; si no está allí, la que usaba la web antigua, bajada del Archive, o la del Cover Art Archive |

Para rehacer los datos de la página después de actualizar `../pitchfork`:

```bash
python scripts/build_data.py
```

Escribe `data/story.json` (los gráficos, 30 KB), `data/reviews.json` (el buscador, unos 5 MB;
GitHub Pages lo sirve comprimido, ~1,3 MB) y `data/spotify.json` (la canción de cada disco, fila
a fila con `reviews.json`; solo se descarga al pulsar «Descargar lista de Spotify»). Después, sube `BG.DATA_V` en `js/common.js`
para que los navegadores no mezclen datos nuevos con los viejos.

También pone las portadas de las reseñas recuperadas. Cada portada sale de un solo sitio, en este orden:

1. Deezer o iTunes, si tienen el mismo disco (mismo artista y mismo título): la página enlaza
   su imagen de 300 px, que carga rápido (unas 1.340).
2. Si no, la que usaba la web antigua, bajada del Internet Archive, o la del Cover Art Archive:
   se copian a `img/covers/` como WebP de unos 7 KB (unas 960; borra las que ya no usa ninguna
   reseña). La página no las enlaza en el Archive porque tarda demasiado en dar una página
   entera de portadas y muchas no llegaban a salir.

Para buscar las de reseñas nuevas (las que ya tiene no las vuelve a buscar):

```bash
cd ../pitchfork
python fork_wayback.py covers --workers 1 --delay 3   # despacio: el Archive bloquea si vas rápido
```

Si el Archive rechaza varias descargas seguidas, se para (código 3): vuelve a lanzarlo más tarde
y sigue donde lo dejó. Las entradas con `"matched": "by hand"` en `wayback_covers.json` son
portadas comprobadas a mano (títulos escritos distinto en las tiendas).

Para buscar en Spotify los discos que faltan (necesita las claves de Spotify en `../pitchfork/.env`;
solo consulta el catálogo, no toca tu cuenta):

```bash
cd ../pitchfork
python fork_playlist.py lista.tsv --delay 1   # un TSV con columnas artist y album
```

Con miles de discos tarda horas (unos 1,6 s por disco; los 28.000 de diciembre de 2026 llevaron
tres tandas), así que mejor dentro de `tmux`. Si Spotify bloquea la aplicación (el bloqueo dura
hasta 24 horas después de empezar), el script guarda lo que tiene, dice cuándo acaba el bloqueo y
para; el mismo comando sigue donde lo dejó. Al terminar, `python scripts/build_data.py` y sube
`BG.DATA_V`.

Con `--research` vuelve a buscar los discos que encontró una búsqueda anterior y se salta los
ya buscados con la actual (así se hizo con `spotify_retry.tsv`, 5.117 discos sin canción, en
diciembre de 2026; unos 3 s por disco). Si el disco no está, la página usa otro del mismo
artista, solo si Spotify lo acredita a su nombre (o con su banda: «Elvis Costello & The
Attractions»); uno con otro artista («Iran & Rangel» para Iran) solo cuenta si es el mismo disco
en otra edición.

`scripts/espana.json` es la lista revisada a mano de artistas de España: el país que da
MusicBrainz tiene errores (The Zombies salían como españoles, Migala como estadounidenses).
Los de `unverified` no se cuentan hasta comprobarlos.

## Cómo se cuentan las cosas

- Los gráficos usan solo **discos nuevos**: sin reediciones ni las reseñas de clásicos de los
  domingos. En las reseñas recuperadas se descartan las de discos que, según MusicBrainz,
  salieron dos o más años antes de la reseña.
- **1996–99** es un solo bloque: las reseñas del Archive solo se pueden fechar como
  "publicada antes de que se archivara la página". Incluye las reseñas de 1999 que sí están en
  la web actual. Las recuperadas que se archivaron por primera vez en 2000 o después
  pueden ser de 1996 a 2000 y no entran en los gráficos (sí en el buscador).
- El país del artista es el de MusicBrainz; el campo de idioma del dataset no se usa
  porque está deducido del país y falla mucho.

## Diseño

Mismo sistema que las otras páginas del sitio: grises y colores de `palette.css`, fuentes
Inter, Space Grotesk y JetBrains Mono, d3 v7. Los colores de los gráficos se han comprobado
con el validador de paletas (daltonismo y contraste, en modo claro y oscuro): morado para
las notas altas y los críticos generosos, rojo para las bajas y los duros, y verde azulado
para los gráficos de una sola serie. Cada gráfico tiene su vista de tabla.

## Publicar

```bash
git add -A && git commit -m "Actualiza los datos" && git push
```
