import type { MusicNext } from "../../types";

const API_URL = "https://miruku.dxrating.net/api/v1";
// Anyone signed in to DXRating can add an alias; one put on more songs than this names none of them.
const MAX_SONGS_PER_ALIAS = 5;
const NOT_AN_ALIAS = /https?:\/\/|👉/;

export interface DxratingAlias {
    song_id: string; // song title
    name: string;
}

// Failing the run keeps the last published metadata; skipping this source would
// drop everything that only it knows until the next successful run.
async function fetchDxrating<T>(path: string, isValid: (data: T) => boolean, retries = 2, delayMs = 500): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
        if (attempt) await new Promise(resolve => setTimeout(resolve, delayMs));
        try {
            const response = await fetch(`${API_URL}${path}`);
            if (!response.ok) throw new Error(`DXRating ${path} responded with HTTP ${response.status}`);
            const data = await response.json() as T;
            if (!isValid(data)) throw new Error(`DXRating ${path} returned no usable data`);
            return data;
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError;
}

export function fetchDxratingAliases(): Promise<DxratingAlias[]> {
    return fetchDxrating<DxratingAlias[]>("/aliases", data => Array.isArray(data) && data.length > 0);
}

export function groupMusicsByTitle(musics: MusicNext[]): Map<string, MusicNext[]> {
    const byTitle = new Map<string, MusicNext[]>();
    for (const music of musics) {
        const sameTitle = byTitle.get(music.title);
        if (sameTitle) sameTitle.push(music);
        else byTitle.set(music.title, [music]);
    }
    return byTitle;
}

/** Ignores case, spaces and full-width forms, so "Ｍilk milk" and "milkmilk" are the same alias. */
function normalizeAlias(alias: string): string {
    return alias.normalize("NFKC").toLowerCase().replace(/[\s\u200B]+/g, "");
}

/** Adds the DXRating aliases a song does not have yet. Songs that share a title are skipped. */
export function mergeDxratingAliases(
    aliasMap: Map<number, string[]>,
    dxratingAliases: DxratingAlias[],
    musics: MusicNext[],
): Map<number, string[]> {
    const songsByAlias = new Map<string, Set<string>>();
    for (const { song_id, name } of dxratingAliases) {
        const key = normalizeAlias(name);
        const songs = songsByAlias.get(key);
        if (songs) songs.add(song_id);
        else songsByAlias.set(key, new Set([song_id]));
    }

    const merged = new Map(aliasMap);
    const seenByMusic = new Map<number, Set<string>>();
    const musicsByTitle = groupMusicsByTitle(musics);
    for (const { song_id, name } of dxratingAliases) {
        const [music, ...sameTitle] = musicsByTitle.get(song_id) ?? [];
        if (!music || sameTitle.length) continue;

        const alias = name.replace(/\u200B/g, "").trim();
        const key = normalizeAlias(alias);
        if (!key || NOT_AN_ALIAS.test(alias) || songsByAlias.get(key)!.size > MAX_SONGS_PER_ALIAS) continue;

        const known = merged.get(music.id) ?? [];
        const seen = seenByMusic.get(music.id) ?? new Set([music.title, ...known].map(normalizeAlias));
        seenByMusic.set(music.id, seen);
        if (seen.has(key)) continue;
        seen.add(key);
        merged.set(music.id, [...known, alias]);
    }
    return merged;
}
