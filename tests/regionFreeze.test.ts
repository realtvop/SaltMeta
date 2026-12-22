import { describe, expect, test } from "bun:test";
import type { AvailableRegion, MusicMetadataNext } from "../types";
import { RegionValueResolver } from "../updater/sources/arcade-songs/regionFreeze";
import type { Song, Version } from "../updater/sources/arcade-songs/types";

const versions = ["OLD", "NEW"].map(version => ({ version, abbr: version, releaseDate: "2026-01-01" })) as Version[];
const KEY = "1:sd:3";
const INTL = "intl" as AvailableRegion;

function songs(newInIntl = 0, newInJp = 5): Song[] {
    const create = (version: string, count: number, intl: (index: number) => boolean) => Array.from({ length: count }, (_, index) => ({
        songId: `${version}-${index}`,
        category: "maimai",
        sheets: [{ version, regions: { jp: true, intl: intl(index), usa: false, cn: false }, regionOverrides: {} }],
    }));
    return [...create("OLD", 5, () => true), ...create("NEW", newInJp, index => index < newInIntl)] as unknown as Song[];
}

function published(intl: number, jp: number, jpHasNew: boolean): MusicMetadataNext {
    const value = (internalLevel: number, version: string) => ({ level: "12", internalLevel, version });
    return {
        versions: [],
        musics: Array.from({ length: 5 }, (_, index) => ({
            id: index + 1,
            category: "maimai",
            charts: [
                { type: "sd", difficulty: 3, regions: { jp: value(jp, "OLD"), intl: value(intl, "OLD") } },
                ...(jpHasNew ? [{ type: "dx", difficulty: 3, regions: { jp: value(12, "NEW") } }] : []),
            ],
        })),
    } as unknown as MusicMetadataNext;
}

const base = { level: "12+", internalLevel: 12.7 };

describe("region constants", () => {
    test("keeps the published value when Japan updates first", () => {
        const resolver = new RegionValueResolver(songs(), versions, published(12.4, 12.4, false));
        expect(resolver.resolve(KEY, INTL, base, {})).toEqual({ level: "12", internalLevel: 12.4 });
    });

    test("keeps a frozen value on later runs", () => {
        const resolver = new RegionValueResolver(songs(), versions, published(12.4, 12.7, true));
        expect(resolver.resolve(KEY, INTL, base, {})).toEqual({ level: "12", internalLevel: 12.4 });
    });

    test("still applies corrections shared with Japan between updates", () => {
        const resolver = new RegionValueResolver(songs(), versions, published(12.4, 12.4, true));
        expect(resolver.resolve(KEY, INTL, base, {})).toEqual(base);
    });

    test("follows Japan again once the server has updated", () => {
        const resolver = new RegionValueResolver(songs(5), versions, published(12.4, 12.7, true));
        expect(resolver.resolve(KEY, INTL, base, {})).toEqual(base);
    });

    test("does not treat one mislabelled song as a server update", () => {
        const resolver = new RegionValueResolver(songs(1), versions, published(12.4, 12.7, true));
        expect(resolver.resolve(KEY, INTL, base, {}).internalLevel).toBe(12.4);
    });

    test("prefers constants given by the source", () => {
        const resolver = new RegionValueResolver(songs(), versions, published(12.4, 12.4, false));
        expect(resolver.resolve(KEY, INTL, base, { level: "12", internalLevelValue: 12.5 })).toEqual({ level: "12", internalLevel: 12.5 });
    });

    test("never pairs an overridden level with the Japanese constant", () => {
        const override = { level: "12", levelValue: 12 };
        const kept = new RegionValueResolver(songs(), versions, published(12.4, 12.7, true));
        expect(kept.resolve(KEY, INTL, base, override)).toEqual({ level: "12", internalLevel: 12.4 });
        const wrong = new RegionValueResolver(songs(), versions, published(12.7, 12.7, true));
        expect(wrong.resolve(KEY, INTL, base, override)).toEqual({ level: "12", internalLevel: 12 });
    });

    test("uses the source as is without published data or for new charts", () => {
        expect(new RegionValueResolver(songs(), versions, null).resolve(KEY, INTL, base, {})).toEqual(base);
        const resolver = new RegionValueResolver(songs(), versions, published(12.4, 12.4, false));
        expect(resolver.resolve("99:sd:3", INTL, base, {})).toEqual(base);
    });
});
