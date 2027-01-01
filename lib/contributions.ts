// Pull requests to open-source projects Piyush doesn't belong to. The texts are
// written by hand. Whether a pull request is merged comes from GitHub, asked at
// most once an hour. If GitHub doesn't answer, the states saved here are shown.

export type ContributionState = "merged" | "open";

export type Contribution = {
  repo: string;
  number: number;
  title: string;
  summary?: string;
  state: ContributionState;
  approved?: boolean; // approved by a maintainer, waiting to be merged
};

export type ContributionGroup = {
  repo: string;
  name: string;
  about: string;
  items: Contribution[];
};

const USERNAME = "piyushshukla11";

export const OPEN_SOURCE_PROJECTS = [
  { repo: "godotengine/godot", name: "Godot Engine", about: "Game engine · Java, Gradle, Android" },
  { repo: "MovingBlocks/Terasology", name: "Terasology", about: "Voxel game · Java" },
  { repo: "4ian/GDevelop", name: "GDevelop", about: "No-code game engine · JavaScript" },
] as const;

export const SAVED_CONTRIBUTIONS: Contribution[] = [
  {
    repo: "godotengine/godot",
    number: 126486,
    title: "Android builds use the chosen Build Tools",
    summary: "One module ignored the configured version, so builds failed on machines without the default one.",
    state: "merged",
  },
  {
    repo: "godotengine/godot",
    number: 126819,
    title: "Backspace works on pre-filled text",
    summary: "Android's hidden text field lost its cursor position, so backspace did nothing until you tapped the text.",
    state: "open",
    approved: true,
  },
  {
    repo: "godotengine/godot",
    number: 127006,
    title: "Emoji are typed and deleted as one character",
    summary: "Each emoji arrived as two halves. That caused errors, and one backspace also deleted the letter before it.",
    state: "open",
  },
  {
    repo: "godotengine/godot",
    number: 127066,
    title: "Long pastes arrive complete",
    summary: "Pasting more than about 600 characters on Android silently lost some of them.",
    state: "open",
  },
  {
    repo: "MovingBlocks/Terasology",
    number: 5419,
    title: "Entity links are restored after loading",
    summary: "Placeholders left over from loading a saved world are now replaced with the real entities.",
    state: "merged",
  },
  {
    repo: "MovingBlocks/Terasology",
    number: 5420,
    title: "No more errors when Discord isn't running",
    summary: "A missing Discord client used to stop the integration for good. Now it retries, then waits quietly.",
    state: "merged",
  },
  {
    repo: "MovingBlocks/Terasology",
    number: 5421,
    title: "New players get the right chunks first",
    summary: "All 27 requests around a new player asked for the same chunk. Each now asks for its own, nearest first.",
    state: "open",
  },
  {
    repo: "MovingBlocks/Terasology",
    number: 5422,
    title: "The nearest chunks load first",
    summary: "Waiting chunks kept their old priority after the player moved on. Now the nearest one is always next.",
    state: "open",
  },
  {
    repo: "4ian/GDevelop",
    number: 9425,
    title: "Spine objects show a placeholder",
    summary: "Objects with a missing animation file were invisible in the scene editor.",
    state: "open",
  },
];

type SearchItem = {
  number?: number;
  title?: string;
  state?: string;
  repository_url?: string;
  pull_request?: { merged_at?: string | null };
};

/**
 * Brings the saved list up to date with a GitHub search result: merged states
 * are updated, new pull requests are added under their own title, and ones that
 * were closed without being merged disappear.
 */
export function mergeContributions(saved: Contribution[], items: SearchItem[]): Contribution[] {
  const key = (repo: string, number: number) => `${repo.toLowerCase()}#${number}`;
  const byKey = new Map(saved.map((item) => [key(item.repo, item.number), item]));
  for (const item of items) {
    const path = item.repository_url?.split("/repos/")[1];
    const project = OPEN_SOURCE_PROJECTS.find((entry) => entry.repo.toLowerCase() === path?.toLowerCase());
    if (!project || !item.number) continue;
    const id = key(project.repo, item.number);
    const merged = Boolean(item.pull_request?.merged_at);
    if (!merged && item.state !== "open") {
      byKey.delete(id);
      continue;
    }
    const known = byKey.get(id) ?? { repo: project.repo, number: item.number, title: item.title ?? `#${item.number}` };
    byKey.set(id, { ...known, state: merged ? "merged" : "open" });
  }
  return [...byKey.values()];
}

/** One group per project: merged first, then approved, then the rest. */
export function groupContributions(list: Contribution[]): ContributionGroup[] {
  const rank = (item: Contribution) => (item.state === "merged" ? 0 : item.approved ? 1 : 2);
  return OPEN_SOURCE_PROJECTS.map((project) => ({
    ...project,
    items: list
      .filter((item) => item.repo === project.repo)
      .sort((a, b) => rank(a) - rank(b) || a.number - b.number),
  })).filter((group) => group.items.length > 0);
}

export async function getContributions(): Promise<Contribution[]> {
  const repos = OPEN_SOURCE_PROJECTS.map((project) => `repo:${project.repo}`).join(" ");
  const url = new URL("https://api.github.com/search/issues");
  url.search = new URLSearchParams({ q: `author:${USERNAME} type:pr ${repos}`, per_page: "100" }).toString();
  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "portfolio-site",
        ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return SAVED_CONTRIBUTIONS;
    const data = (await response.json()) as { items?: SearchItem[] };
    return Array.isArray(data.items) ? mergeContributions(SAVED_CONTRIBUTIONS, data.items) : SAVED_CONTRIBUTIONS;
  } catch {
    return SAVED_CONTRIBUTIONS;
  }
}

export const contributionUrl = (item: Contribution) => `https://github.com/${item.repo}/pull/${item.number}`;
