import { describe, expect, test } from "bun:test";
import { removeTitleAliases } from "../updater/sources/aliases";

describe("title aliases", () => {
    test("drops the title in any case, spacing or width", () => {
        expect(removeTitleAliases("True Love Song", ["True Love Song", "true love song", "TrueLoveSong", "ＴＲＵＥ love song", "真爱歌"]))
            .toEqual(["真爱歌"]);
    });

    test("keeps aliases that contain the title or differ in punctuation", () => {
        expect(removeTitleAliases("BANG!", ["bang", "BANG! 2"])).toEqual(["bang", "BANG! 2"]);
    });
});
