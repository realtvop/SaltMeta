import { describe, expect, test } from "bun:test";
import type { MusicNext } from "../types";
import { mergeDxratingAliases } from "../updater/sources/dxrating";

function makeMusic(id: number, title: string): MusicNext {
    return { id, title, artist: "Artist", bpm: 180, category: "maimai", isLocked: false, charts: [] };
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
