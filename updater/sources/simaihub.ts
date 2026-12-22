import type { SongIDCandidate } from "./songid";

const CHARTS_URL = "https://simaihub.dev/api/charts";
const DIFFICULTIES = ["basic", "advanced", "expert", "master", "remaster", "utage"];
const GENRES: Record<number, string> = {
    101: "POPS＆アニメ",
    102: "niconico＆ボーカロイド",
    103: "東方Project",
    104: "ゲーム＆バラエティ",
    105: "maimai",
    106: "オンゲキ＆CHUNITHM",
    107: "宴会場",
};

export interface SimaiHubChart {
    music_id: number;
    name: string;
    artist: string;
    bpm: number;
    version_id: number;
    category_id: number;
    difficulties: Record<string, { difficulty: number } | undefined>;
}

// 27008 -> "Ver1.70.00", the format used by AquaDX.
function toVersion(versionId: number): string | undefined {
    if (versionId < 20000) return undefined;
    const minor = Math.floor((versionId - 20000) / 500) * 5;
    return `Ver1.${minor.toString().padStart(2, "0")}.00`;
}

export function toSimaiHubCandidate(chart: SimaiHubChart): SongIDCandidate {
    return {
        id: String(chart.music_id),
        name: chart.name,
        ver: toVersion(chart.version_id),
        composer: chart.artist,
        genre: GENRES[chart.category_id],
        bpm: chart.bpm,
        notes: DIFFICULTIES.flatMap(key => {
            const chartDifficulty = chart.difficulties[key];
            return chartDifficulty ? [{ lv: chartDifficulty.difficulty }] : [];
        }),
    };
}

// Failing the run keeps the last published metadata; skipping this source would
// drop every song that only it knows until the next successful run.
export async function fetchSimaiHubCandidates(retries = 2, delayMs = 500): Promise<SongIDCandidate[]> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
        if (attempt) await new Promise(resolve => setTimeout(resolve, delayMs));
        try {
            const response = await fetch(CHARTS_URL);
            if (!response.ok) throw new Error(`SimaiHub responded with HTTP ${response.status}`);
            const charts = await response.json() as SimaiHubChart[];
            if (!Array.isArray(charts) || !charts.length) throw new Error("SimaiHub returned no charts");
            return charts.map(toSimaiHubCandidate);
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError;
}
