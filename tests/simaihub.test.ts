import { describe, expect, test } from "bun:test";
import { addMissingCandidates } from "../updater/sources/songid";
import { toSimaiHubCandidate, type SimaiHubChart } from "../updater/sources/simaihub";

const chart: SimaiHubChart = {
    music_id: 12042,
    name: "New Song",
    artist: "Artist",
    bpm: 180,
    version_id: 27008,
    category_id: 106,
    difficulties: {
        master: { difficulty: 13.7 },
        basic: { difficulty: 3 },
        expert: { difficulty: 11 },
        advanced: { difficulty: 6.8 },
    },
};

describe("SimaiHub song IDs", () => {
    test("converts a chart to a song ID candidate", () => {
        expect(toSimaiHubCandidate(chart)).toEqual({
            id: "12042",
            name: "New Song",
            ver: "Ver1.70.00",
            composer: "Artist",
            genre: "オンゲキ＆CHUNITHM",
            bpm: 180,
            notes: [{ lv: 3 }, { lv: 6.8 }, { lv: 11 }, { lv: 13.7 }],
        });
    });

    test("maps version IDs to the AquaDX format", () => {
        expect(toSimaiHubCandidate({ ...chart, version_id: 20500 }).ver).toBe("Ver1.05.00");
        expect(toSimaiHubCandidate({ ...chart, version_id: 22501 }).ver).toBe("Ver1.25.00");
        expect(toSimaiHubCandidate({ ...chart, version_id: 19900 }).ver).toBeUndefined();
    });

    test("only adds IDs that are not known yet", () => {
        const merged = addMissingCandidates(
            [{ id: "167", name: "GO!!!" }],
            [{ id: "167", name: "GO!!! [SD]" }, { id: "12042", name: "New Song" }],
        );
        expect(merged).toEqual([{ id: "167", name: "GO!!!" }, { id: "12042", name: "New Song" }]);
    });
});
