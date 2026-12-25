import { tagLanguages, type ChartNext, type LocalizedText, type MusicMetadataNext, type MusicNext } from "../../types";

const API_URL = "https://miruku.dxrating.net/api/v1";
// Anyone signed in to DXRating can add an alias; one put on more songs than this names none of them.
const MAX_SONGS_PER_ALIAS = 5;
const NOT_AN_ALIAS = /https?:\/\/|👉/;

export interface DxratingAlias {
    song_id: string; // song title
    name: string;
}

type DxratingText = Record<string, string>; // by language code

export interface DxratingTags {
    tagGroups: { id: number; localized_name: DxratingText }[];
    tags: { id: number; group_id: number | null; localized_name: DxratingText; localized_description?: DxratingText }[];
    tagSongs: {
        song_id: string; // song title
        sheet_type: string;
        sheet_difficulty: string;
        tag_id: number;
    }[];
}

const CHART_TYPES: Record<string, ChartNext["type"]> = { std: "sd", dx: "dx", utage: "utage", utage2p: "utage" };
const DIFFICULTIES: Record<string, ChartNext["difficulty"]> = { basic: 0, advanced: 1, expert: 2, master: 3, remaster: 4 };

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

export function fetchDxratingTags(): Promise<DxratingTags> {
    return fetchDxrating<DxratingTags>("/tags", data =>
        [data?.tagGroups, data?.tags, data?.tagSongs].every(list => Array.isArray(list) && list.length > 0));
}

function groupMusicsByTitle(musics: MusicNext[]): Map<string, MusicNext[]> {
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

/** A language without a text gets the English one, or any other there is. */
function toLocalizedText(text: DxratingText | undefined): LocalizedText | undefined {
    const fallback = text?.en || Object.values(text ?? {}).find(Boolean);
    if (!text || !fallback) return undefined;
    return Object.fromEntries(tagLanguages.map(language => [language, text[language] || fallback])) as LocalizedText;
}

/**
 * Adds the DXRating tags to the charts they are on, matched by title, type and difficulty. Songs that share a
 * title are told apart by which of them has the chart; a tag that fits several charts is skipped. A chart with
 * every tag there is gets none, since that says nothing about it.
 */
export function addDxratingTags(metadata: MusicMetadataNext, source: DxratingTags): MusicMetadataNext {
    const byId = (a: { id: number }, b: { id: number }) => a.id - b.id;
    const tagGroups = source.tagGroups.flatMap(({ id, localized_name }) => {
        const name = toLocalizedText(localized_name);
        return name ? [{ id, name }] : [];
    }).sort(byId);
    const tags = source.tags.flatMap(({ id, group_id, localized_name, localized_description }) => {
        const name = toLocalizedText(localized_name);
        const description = toLocalizedText(localized_description);
        return name ? [{ id, groupId: group_id, name, ...(description ? { description } : {}) }] : [];
    }).sort(byId);

    const knownTags = new Set(tags.map(tag => tag.id));
    const musicsByTitle = groupMusicsByTitle(metadata.musics);
    const tagsByChart = new Map<ChartNext, Set<number>>();
    for (const { song_id, sheet_type, sheet_difficulty, tag_id } of source.tagSongs) {
        if (!knownTags.has(tag_id)) continue;
        const type = CHART_TYPES[sheet_type];
        const difficulty = type === "utage" ? 10 : DIFFICULTIES[sheet_difficulty];
        const [chart, ...others] = (musicsByTitle.get(song_id) ?? [])
            .flatMap(music => music.charts)
            .filter(chart => chart.type === type && chart.difficulty === difficulty);
        if (!chart || others.length) continue;
        const chartTags = tagsByChart.get(chart);
        if (chartTags) chartTags.add(tag_id);
        else tagsByChart.set(chart, new Set([tag_id]));
    }

    return {
        ...metadata,
        tagGroups,
        tags,
        musics: metadata.musics.map(music => ({
            ...music,
            charts: music.charts.map(chart => {
                const chartTags = tagsByChart.get(chart);
                if (!chartTags || chartTags.size === tags.length) return chart;
                return { ...chart, tags: [...chartTags].sort((a, b) => a - b) };
            }),
        })),
    };
}
