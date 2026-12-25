import { describe, expect, test } from "bun:test";
import {
    compactNextMusicMetadata,
    convertNextCompactedToNormal,
    convertNextToLegacy,
    type ChartNext,
    type MusicMetadataNext,
    type MusicNext,
} from "../types";
import { addDxratingTags, mergeDxratingAliases, type DxratingTags } from "../updater/sources/dxrating";

function makeMusic(id: number, title: string, charts: ChartNext[] = []): MusicNext {
    return { id, title, artist: "Artist", bpm: 180, category: "maimai", isLocked: false, charts };
}

function makeChart(type: ChartNext["type"], difficulty: ChartNext["difficulty"]): ChartNext {
    return {
        type,
        difficulty,
        noteDesigner: "",
        noteCounts: { tap: 1, hold: 0, slide: 0, touch: type === "sd" ? null : 0, break: 0, total: 1 },
        regions: { jp: { level: "13", internalLevel: 13, version: "CiRCLE" } },
    };
}

describe("DXRating aliases", () => {
    test("adds new aliases after the known ones", () => {
        const known = new Map([[8, ["真爱歌"]]]);
        const merged = mergeDxratingAliases(
            known,
            [{ song_id: "True Love Song", name: " 糖糖 " }, { song_id: "Future", name: "未来" }],
            [makeMusic(8, "True Love Song"), makeMusic(17, "Future")],
        );
        expect(merged).toEqual(new Map([[8, ["真爱歌", "糖糖"]], [17, ["未来"]]]));
        expect(known.get(8)).toEqual(["真爱歌"]);
    });

    test("skips aliases that only differ in case, spaces or width, and the title itself", () => {
        const merged = mergeDxratingAliases(
            new Map([[8, ["Milk Milk"]]]),
            ["milkmilk", "ＭＩＬＫ milk", "true love song", "TLS", "tls", "\u200B"].map(name => ({ song_id: "True Love Song", name })),
            [makeMusic(8, "True Love Song")],
        );
        expect(merged.get(8)).toEqual(["Milk Milk", "TLS"]);
    });

    test("skips links and aliases put on more than 5 songs", () => {
        const titles = ["A1", "A2", "A3", "A4", "A5", "A6"];
        const merged = mergeDxratingAliases(
            new Map(),
            [
                ...titles.map(song_id => ({ song_id, name: "area" })),
                ...titles.slice(0, 5).map(song_id => ({ song_id, name: "five" })),
                { song_id: "A1", name: "https://example.com" },
                { song_id: "A1", name: "👉link" },
            ],
            titles.map((title, index) => makeMusic(index + 1, title)),
        );
        expect(merged.get(1)).toEqual(["five"]);
        expect(merged.has(6)).toBe(false);
    });

    test("skips unknown songs and songs that share a title", () => {
        const merged = mergeDxratingAliases(
            new Map(),
            [{ song_id: "Link", name: "链接" }, { song_id: "Deleted", name: "删除" }],
            [makeMusic(131, "Link"), makeMusic(383, "Link")],
        );
        expect(merged.size).toBe(0);
    });
});

describe("DXRating tags", () => {
    const name = (text: string) => ({ en: text, ja: `${text} ja`, ko: `${text} ko`, "zh-Hans": `${text} zh` });
    const localized = (text: string) => ({ "zh-Hans": `${text} zh`, ja: `${text} ja`, en: text });
    const definitions = {
        tagGroups: [{ id: 2, localized_name: name("Difficulty") }, { id: 1, localized_name: name("Patterns") }],
        tags: [
            { id: 10, group_id: 1, localized_name: name("Chain Slide"), localized_description: name("One stroke") },
            { id: 3, group_id: 1, localized_name: name("Spinning") },
            { id: 11, group_id: 2, localized_name: { en: "Overrated" } },
        ],
    };
    const tagOn = (song_id: string, sheet_type: string, sheet_difficulty: string, ...ids: number[]): DxratingTags["tagSongs"] =>
        ids.map(tag_id => ({ song_id, sheet_type, sheet_difficulty, tag_id }));
    const tagsOf = (metadata: MusicMetadataNext) => metadata.musics.map(music => music.charts.map(chart => chart.tags));

    test("keeps three languages, sorted by id, and falls back to English", () => {
        const { tagGroups, tags } = addDxratingTags({ versions: [], musics: [] }, { ...definitions, tagSongs: [] });
        expect(tagGroups).toEqual([{ id: 1, name: localized("Patterns") }, { id: 2, name: localized("Difficulty") }]);
        expect(tags).toEqual([
            { id: 3, groupId: 1, name: localized("Spinning") },
            { id: 10, groupId: 1, name: localized("Chain Slide"), description: localized("One stroke") },
            { id: 11, groupId: 2, name: { "zh-Hans": "Overrated", ja: "Overrated", en: "Overrated" } },
        ]);
    });

    test("puts tags on the chart with the same type and difficulty", () => {
        const musics = [
            makeMusic(8, "Song", [makeChart("sd", 3), makeChart("dx", 3), makeChart("dx", 4)]),
            makeMusic(100018, "[光]Song", [makeChart("utage", 10)]),
        ];
        const tagged = addDxratingTags({ versions: [], musics }, {
            ...definitions,
            tagSongs: [
                ...tagOn("Song", "dx", "master", 10, 3, 999),
                ...tagOn("Song", "std", "master", 11),
                ...tagOn("Song", "std", "remaster", 3),
                ...tagOn("[光]Song", "utage2p", "【光】", 3),
                ...tagOn("Deleted", "dx", "master", 3),
            ],
        });
        expect(tagsOf(tagged)).toEqual([[[11], [3, 10], undefined], [[3]]]);
    });

    test("tells songs that share a title apart by their charts", () => {
        const musics = [
            makeMusic(131, "Link", [makeChart("sd", 3), makeChart("sd", 4)]),
            makeMusic(383, "Link", [makeChart("sd", 3)]),
        ];
        const tagged = addDxratingTags({ versions: [], musics }, {
            ...definitions,
            tagSongs: [...tagOn("Link", "std", "remaster", 3), ...tagOn("Link", "std", "master", 10)],
        });
        expect(tagsOf(tagged)).toEqual([[undefined, [3]], [undefined]]);
    });

    test("leaves a chart that has every tag untagged", () => {
        const tagged = addDxratingTags({ versions: [], musics: [makeMusic(8, "Song", [makeChart("dx", 3)])] }, {
            ...definitions,
            tagSongs: tagOn("Song", "dx", "master", 3, 10, 11),
        });
        expect(tagsOf(tagged)).toEqual([[undefined]]);
    });

    test("round-trips through the compacted format, and stays out of the legacy one", () => {
        const versions = [{ version: "CiRCLE", word: "C", releaseDate: "2026-01-01", cnVerOverride: null }];
        const musics = [makeMusic(8, "Song", [makeChart("dx", 3), makeChart("dx", 4)])];
        const tagged = addDxratingTags({ versions, musics }, { ...definitions, tagSongs: tagOn("Song", "dx", "master", 3) });

        const compacted = compactNextMusicMetadata(tagged);
        expect(compacted.musics[0]![6].map(chart => chart.length)).toEqual([7, 6]);
        expect(convertNextCompactedToNormal(JSON.parse(JSON.stringify(compacted)))).toEqual(tagged);

        const legacy = convertNextToLegacy(tagged);
        expect(Object.keys(legacy).sort()).toEqual(["musics", "versions"]);
        expect("tags" in legacy.musics[0]!.charts[0]!).toBe(false);
    });
});
