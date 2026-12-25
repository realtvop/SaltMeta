# maimai DX music metadata updater

## Sources

- General Data: [arcade-songs](https://arcade-songs.zetaraku.dev/maimai/)
- Chinese chart level/internal level/version: [落雪](https://maimai.lxns.net/api/v0/maimai/song/list)
- Song IDs: [AquaNet](https://aquadx.net/), [SimaiHub](https://simaihub.dev/) (songs AquaNet does not have yet)
- Covers: [AquaNet](https://aquadx.net/)

- Chart tags: [DXRating](https://dxrating.net) (Data from DXRating)

### Chart tags

DXRating tags are matched by song title, chart type and difficulty (`sources/dxrating.ts`). Only the Chinese, Japanese and English texts are kept. A chart that has every tag gets none.

### Region constants

arcade-songs lists other servers as differences from Japan, and those can lag behind a Japanese update.
While the international or US server is on an older version, its previously published level and constant are kept unless the source gives an explicit value (`sources/arcade-songs/regionFreeze.ts`).

### Chinese Aliases

- [落雪](https://maimai.lxns.net)
- yuzuchan
- [DXRating](https://dxrating.net) (Data from DXRating)

Aliases that only repeat the title (ignoring case, spaces and full-width forms) are dropped, whatever the source; yuzuchan has one for most songs.

DXRating aliases are matched by song title and come last. Skipped are aliases a song already has (ignoring case, spaces and full-width forms), links, aliases put on more than 5 songs, and songs that share a title (`sources/dxrating.ts`).
