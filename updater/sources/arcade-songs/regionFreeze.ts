import type { AvailableRegion, ChartNext, MusicMetadataNext } from "../../../types";
import type { Regions } from "./types/Regions";
import type { Sheet, Song, Version } from "./types";

// arcade-songs describes the Japanese server and lists differences for the others.
// When Japan updates, those differences can take weeks to appear, so a server that
// is still on an older version would silently take over the new Japanese constants.
// Until it catches up, its last published values are kept instead.

const JP = "jp" as AvailableRegion;
const FOLLOWING_REGIONS = ["intl", "us"] as AvailableRegion[];
type PublishedRegion = NonNullable<ChartNext["regions"]["jp"]>;

interface ChartValue {
    level: string;
    internalLevel: number;
}

export interface RegionOverride {
    level?: string;
    levelValue?: number;
    internalLevel?: string | number;
    internalLevelValue?: number;
    version?: string | number;
}

// A single mislabelled song must not look like a server update.
const MIN_SONGS_IN_VERSION = 5;

function getSourceRegion(region: AvailableRegion): keyof Regions {
    return (region === "us" ? "usa" : region) as keyof Regions;
}

export function getRegionOverride(sheet: Sheet, region: AvailableRegion): RegionOverride {
    return (sheet.regionOverrides as Record<string, RegionOverride> | undefined)?.[getSourceRegion(region)] ?? {};
}

export function createPublishedChartKey(musicId: number, type: string, difficulty: number): string {
    return `${musicId}:${type}:${difficulty}`;
}

function getLatestVersion(songsByVersion: Map<string, Set<string>>, versions: string[]): number {
    return versions.findLastIndex(version => (songsByVersion.get(version)?.size ?? 0) >= MIN_SONGS_IN_VERSION);
}

function addSong(songsByVersion: Map<string, Set<string>>, version: string | number, song: string) {
    const key = String(version);
    const songs = songsByVersion.get(key) ?? new Set<string>();
    songs.add(song);
    songsByVersion.set(key, songs);
}

function getUpstreamLatestVersion(songs: Song[], versions: string[], region: AvailableRegion): number {
    const songsByVersion = new Map<string, Set<string>>();
    for (const song of songs) {
        if (song.category === "宴会場") continue;
        for (const sheet of song.sheets) {
            if (!sheet.regions[getSourceRegion(region)]) continue;
            addSong(songsByVersion, getRegionOverride(sheet, region).version ?? sheet.version, song.songId);
        }
    }
    return getLatestVersion(songsByVersion, versions);
}

function getPublishedLatestJpVersion(published: MusicMetadataNext, versions: string[]): number {
    const songsByVersion = new Map<string, Set<string>>();
    for (const music of published.musics) {
        if (music.category === "宴会場") continue;
        for (const chart of music.charts) {
            if (chart.regions.jp) addSong(songsByVersion, chart.regions.jp.version, String(music.id));
        }
    }
    return getLatestVersion(songsByVersion, versions);
}

function getDisplayLevel(internalLevel: number): string {
    const hasPlus = internalLevel >= 7 && Math.round(internalLevel * 10) % 10 >= 6;
    return `${Math.floor(internalLevel)}${hasPlus ? "+" : ""}`;
}

export class RegionValueResolver {
    private readonly publishedCharts = new Map<string, ChartNext["regions"]>();
    private readonly behindRegions = new Set<AvailableRegion>();
    private readonly jpJustUpdated: boolean;

    constructor(songs: Song[], versionList: Version[], published: MusicMetadataNext | null) {
        const versions = versionList.map(({ version }) => version);
        const jpVersion = getUpstreamLatestVersion(songs, versions, JP);
        for (const region of FOLLOWING_REGIONS) {
            if (getUpstreamLatestVersion(songs, versions, region) < jpVersion) this.behindRegions.add(region);
        }
        this.jpJustUpdated = published !== null && getPublishedLatestJpVersion(published, versions) < jpVersion;

        for (const music of published?.musics ?? []) {
            for (const chart of music.charts) {
                if (chart.type === "utage") continue;
                this.publishedCharts.set(createPublishedChartKey(music.id, chart.type, chart.difficulty), chart.regions);
            }
        }
    }

    resolve(chartKey: string, region: AvailableRegion, base: ChartValue, override: RegionOverride): ChartValue {
        const level = override.level ?? base.level;
        const overriddenConstant = override.internalLevelValue
            ?? (override.internalLevel === undefined ? undefined : Number(override.internalLevel));
        if (overriddenConstant !== undefined) return { level, internalLevel: overriddenConstant };

        const published = this.publishedCharts.get(chartKey);
        const previous = published?.[region];

        // Only the level is known to differ, so the Japanese constant cannot be right.
        if (override.level !== undefined && override.level !== base.level) {
            if (previous && getDisplayLevel(previous.internalLevel) === level) {
                return { level, internalLevel: previous.internalLevel };
            }
            return { level, internalLevel: override.levelValue ?? base.internalLevel };
        }

        if (previous && this.behindRegions.has(region) && this.isFrozen(previous, published?.jp)) {
            return { level: previous.level, internalLevel: previous.internalLevel };
        }
        return { level, internalLevel: base.internalLevel };
    }

    // Values that still matched Japan before this run keep following it, so ordinary
    // corrections between two Japanese updates reach every server.
    private isFrozen(previous: PublishedRegion, previousJp: PublishedRegion | null | undefined): boolean {
        return this.jpJustUpdated || (!!previousJp && previous.internalLevel !== previousJp.internalLevel);
    }
}
