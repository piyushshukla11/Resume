// Everything here can be checked in the linked repository. Snippets are copied
// from real files and link to the exact lines (`npm run check:snippets` compares
// them with GitHub), and a number only appears if the repository backs it up.

export type ProjectCategory = "systems" | "ai" | "games";

export type PortfolioProject = {
  id: string;
  title: string;
  subtitle: string;
  category: ProjectCategory;
  tags: string[];
  summary: string;
  architecture: string[];
  outcomes: string[];
  githubUrl: string;
  demoUrl?: string;
  featured: boolean;
  team?: boolean; // built together with others
  status?: "design"; // documents only, nothing built yet
  problemStatement?: string;
  technicalDeepDive?: string[];
  challengesSolved?: string[];
  metrics?: { label: string; value: string }[];
  codeHighlight?: { language: string; filename: string; url: string; snippet: string };
};

export const featuredProjects: PortfolioProject[] = [
  {
    id: "polyexecution-studio2",
    title: "PolyExecution Studio 2 (PES 2)",
    subtitle: "Linux sandbox built around 27 programming environments",
    category: "systems",
    tags: ["C", "cgroups v2", "Namespaces", "seccomp-bpf", "Python", "gRPC", "React"],
    summary: "Runs untrusted code inside a sandbox written in C. Each of the 27 programming environments is described by a typed adapter that sets how it compiles, what it may call and how much it may use.",
    problemStatement: "Anyone can paste anything into an online code editor. The machine behind it has to run that code without letting it read files, reach the network, start endless processes or use up the memory. Different languages need different freedoms: what is normal for a JVM looks like an attack from a small C program.",
    technicalDeepDive: [
      "The runner starts each program with clone() in new user, mount, process, network and IPC namespaces, then confines it to its own root directory.",
      "cgroups v2 caps memory, CPU and the number of processes. The group is removed when the run ends.",
      "Each adapter names its own seccomp profile, so C# gets the calls its runtime needs and C does not.",
      "A Python gRPC worker runs the jobs. A gateway turns web requests into gRPC calls and limits request size and the number of connections.",
    ],
    challengesSolved: [
      "Honest support: a language is only marked as supported after a real program has passed through the whole sandbox. Some of the 27 still wait for their toolchain.",
      "Failing closed: if any part of the isolation cannot be set up, the program never starts.",
      "Attack tests: the sandbox is tested with fork bombs, memory bombs, output floods, network attempts and programs that snoop around the file system.",
    ],
    metrics: [
      { label: "Environments defined", value: "27" },
      { label: "Isolation", value: "5 namespaces" },
      { label: "System calls", value: "seccomp, per language" },
      { label: "Limits", value: "cgroups v2" },
    ],
    codeHighlight: {
      language: "c",
      filename: "sandbox/src/runner.c",
      url: "https://github.com/piyushshukla11/polyexecution-studio2/blob/7a6d1f61ea1a7ac50caf4ce7da22e32dfb1838d2/sandbox/src/runner.c#L262-L275",
      snippet: `if (apply_child_limits(ctx->config) != 0) child_error(ctx->exec_error_write, errno);
if (setup_mounts(ctx) != 0) child_error(ctx->exec_error_write, errno);
if (chroot(ctx->rootfs) != 0 || chdir("/") != 0) child_error(ctx->exec_error_write, errno);
if (chdir("/workspace") != 0) child_error(ctx->exec_error_write, errno);

/* Remove namespace capabilities after mount/root setup and before running user code. */
struct __user_cap_header_struct cap_header = {
    .version = _LINUX_CAPABILITY_VERSION_3,
    .pid = 0
};
struct __user_cap_data_struct cap_data[2] = {{0}};
if (syscall(SYS_capset, &cap_header, cap_data) != 0) child_error(ctx->exec_error_write, errno);
if (prctl(PR_SET_DUMPABLE, 0, 0, 0, 0) != 0) child_error(ctx->exec_error_write, errno);
if (seccomp_apply_profile(ctx->config->seccomp_profile) != 0) child_error(ctx->exec_error_write, errno);`,
    },
    architecture: [
      "Browser studio: React and the Monaco editor, with a language picker that shows what really works.",
      "Gateway: checks requests, limits their size and streams progress back.",
      "Worker: picks the adapter, compiles and runs, and reports time and memory from the kernel.",
      "C runner: namespaces, cgroups, a private root and a seccomp filter around every program.",
    ],
    outcomes: [
      "Compiling and running both happen inside the sandbox, so a hostile build step is contained as well.",
      "The whole system starts with Docker Compose and only listens on the local machine by default.",
    ],
    githubUrl: "https://github.com/piyushshukla11/polyexecution-studio2",
    featured: true,
  },
  {
    id: "polyexecution-studio",
    title: "PolyExecution Studio (PES 1)",
    subtitle: "Shared code editor in the browser with a C sandbox behind it",
    category: "systems",
    tags: ["C", "Linux namespaces", "cgroups v2", "Kotlin", "gRPC", "Java 21", "Yjs"],
    summary: "Several people edit the same file in the browser and run it together. A Java gateway handles the rooms, a Kotlin worker runs the jobs, and a sandbox written in C keeps them contained.",
    problemStatement: "A shared editor has two hard halves. Edits from several people have to end up the same for everyone, and the code they run must not be able to harm the server.",
    technicalDeepDive: [
      "The C runner handles the process from start to finish: limits, pipes that never block, and a clean-up that leaves no process behind.",
      "Isolation uses user, mount, process and network namespaces, pivot_root into a temporary file system, dropped capabilities and a seccomp allowlist.",
      "The Kotlin worker reports compiling and running when they really start, not on a timer. Java 21 virtual threads drain the output.",
      "Edits are merged with Yjs, so everyone in a room ends with the same text. The gateway only passes updates on inside the room.",
    ],
    challengesSolved: [
      "Memory limits: a program that runs out of memory is reported as such, not as a crash, and cannot escape into swap.",
      "Overload: a run is refused with a clear message when the room or the server is busy.",
      "Node.js and the JVM: both need more address space than they use, so that limit is set apart from real memory.",
    ],
    metrics: [
      { label: "Languages", value: "5" },
      { label: "Load test", value: "50 runs at once" },
      { label: "Editing", value: "Yjs CRDT" },
      { label: "If setup fails", value: "Nothing runs" },
    ],
    codeHighlight: {
      language: "c",
      filename: "sandbox-daemon/sandbox.c",
      url: "https://github.com/piyushshukla11/polyexecution-studio/blob/94c41af1e337c7e5a21b0c92f8f1a808d7f0adb0/sandbox-daemon/sandbox.c#L233-L251",
      snippet: `static int cleanup_job_resources(phase2_cgroup_t *cgroup, const char *root_mountpoint) {
    int result = 0;
    int saved_errno = 0;
    if (cgroup && cgroup->active) {
        if (phase2_cgroup_kill(cgroup) < 0) {
            result = -1;
            saved_errno = errno;
        } else if (phase2_cgroup_remove(cgroup) < 0) {
            result = -1;
            saved_errno = errno;
        }
    }
    if (root_mountpoint && root_mountpoint[0] != '\\0' && phase2_rootfs_remove_mountpoint(root_mountpoint) < 0) {
        if (result == 0) saved_errno = errno;
        result = -1;
    }
    if (result < 0) errno = saved_errno;
    return result;
}`,
    },
    architecture: [
      "Web client: Monaco editor with shared cursors, input, output and run times.",
      "Java gateway: rooms, rate limits and the WebSocket connection.",
      "Kotlin worker: compiles and runs jobs over gRPC and streams their progress.",
      "C sandbox: the only part that starts a user's program.",
    ],
    outcomes: [
      "C, Python, Java, Kotlin and Node.js run from the browser to the sandbox and back.",
      "50 rooms running code at the same moment pass the load test on one machine.",
    ],
    githubUrl: "https://github.com/piyushshukla11/polyexecution-studio",
    featured: true,
  },
  {
    id: "voyage",
    title: "Voyage: Lunar Image Registration",
    subtitle: "Lines up Chandrayaan-2 photos of the Moon with NASA's reference images",
    category: "ai",
    team: true,
    tags: ["Python", "PyTorch", "OpenCV", "LightGlue", "LightGBM", "FastAPI", "React"],
    summary: "Matches images from three Chandrayaan-2 instruments with reference images from NASA's Lunar Reconnaissance Orbiter, and measures how good each match is. Built for Smart India Hackathon 2026 (PS-26166).",
    problemStatement: "Two photos of the same crater can look nothing alike. The Sun stands elsewhere, so the shadows point another way, and one camera sees far finer detail than the other. There is also no ground truth on the Moon to check the answer against.",
    technicalDeepDive: [
      "Five matchers run for real on each request: SIFT, LNIFT, RIFT2, SuperPoint with LightGlue, and one that compares the layout of craters.",
      "A LightGBM model looks at 13 properties of an image pair, such as the change in sunlight and scale, and suggests a matcher.",
      "MAGSAC++ removes wrong matches. What remains is refined below one pixel with a Tukey window, a three-level pyramid and a parabola fitted to the peak.",
      "Generated pairs record the exact distortion used, so the result can be scored against the truth.",
    ],
    challengesSolved: [
      "No invented values: a number the server did not measure is shown as a dash.",
      "Uploads: real mission files in PDS-4 and GeoTIFF format are accepted, with limits on size and zip contents.",
      "Known limit: the matcher selector was trained on 8 samples and misses two of its own targets. The README says so.",
    ],
    metrics: [
      { label: "Matchers", value: "5" },
      { label: "Pair properties", value: "13" },
      { label: "Instruments", value: "OHRC, TMC-2, IIRS" },
      { label: "Outlier removal", value: "MAGSAC++" },
    ],
    codeHighlight: {
      language: "python",
      filename: "src/refinement/local.py",
      url: "https://github.com/piyushshukla11/Voyage/blob/b35d4eddb3d1c84d2a148ae3d984e04a543f851a/src/refinement/local.py#L124-L144",
      snippet: `# Paraboloid fit: dx = (f(-1) - f(+1)) / (2*(f(-1) - 2*f(0) + f(+1)))
# Applied separately for col and row directions
fx_m = float(nbr[1, 0])   # col-1
fx_0 = float(nbr[1, 1])   # col centre
fx_p = float(nbr[1, 2])   # col+1

fy_m = float(nbr[0, 1])   # row-1
fy_0 = float(nbr[1, 1])   # row centre
fy_p = float(nbr[2, 1])   # row+1

denom_c = 2.0 * (fx_m - 2.0 * fx_0 + fx_p)
denom_r = 2.0 * (fy_m - 2.0 * fy_0 + fy_p)

dx = (fx_m - fx_p) / denom_c if abs(denom_c) > 1e-12 else 0.0
dy = (fy_m - fy_p) / denom_r if abs(denom_r) > 1e-12 else 0.0

# Clamp to ±1 px (sanity guard)
dx = float(np.clip(dx, -1.0, 1.0))
dy = float(np.clip(dy, -1.0, 1.0))

return dx, dy, sharpness`,
    },
    architecture: [
      "Reading: mission files, their metadata and the matching reference image.",
      "Matching: five matchers behind one interface, chosen by hand or by the selector.",
      "Checking: wrong matches removed, then error, overlap and coverage measured.",
      "Dashboard: a 3D globe, side-by-side views and exports for mapping tools.",
    ],
    outcomes: [
      "One Docker image serves the API and the dashboard together.",
      "Tie points can be exported for ISIS and QGIS, the tools mapping teams already use.",
    ],
    githubUrl: "https://github.com/piyushshukla11/Voyage",
    featured: true,
  },
  {
    id: "prism",
    title: "PRISM Review Intelligence",
    subtitle: "Finds what customers complain about, and whether it is one batch or the product",
    category: "ai",
    team: true,
    tags: ["Node.js", "Express", "React", "Transformers.js", "D3.js", "Sarvam AI"],
    summary: "Collects product reviews in several languages, works out which feature each one is about, and links similar complaints in a graph to show whether a problem is isolated, tied to one batch or everywhere.",
    problemStatement: "An average rating says that something is wrong, but not what. Reviews arrive in several languages, repeat each other and include spam, so a real defect is easy to miss until it is expensive.",
    technicalDeepDive: [
      "Every review passes seven stages, from translation to follow-up survey.",
      "A small language model (MiniLM) compares each review with seven product features, such as battery life or packaging.",
      "Reviews are linked when they share features, mood and week. Connected groups are then labelled systemic, batch or isolated.",
      "Weekly totals per feature show what changed, and a week with more than 60% negative reviews raises a flag.",
    ],
    challengesSolved: [
      "Spam: exact copies, near copies and empty praise are filtered out before they count.",
      "Languages: Sarvam AI turns Indian languages into English first. If it is down, the original text is used.",
    ],
    metrics: [
      { label: "Pipeline", value: "7 stages" },
      { label: "Features tracked", value: "7" },
      { label: "Near copies", value: "Cosine above 0.92" },
      { label: "Hack Malenadu ’26", value: "Top 12" },
    ],
    codeHighlight: {
      language: "javascript",
      filename: "server/pipeline/graph.js",
      url: "https://github.com/piyushshukla11/PRISM2/blob/872b08b7740086d24008195c3c199827e61d866a/server/pipeline/graph.js#L74-L90",
      snippet: `// Feature overlap
const sharedFeatures = features.filter(f => existFeatures.includes(f));
const allFeatures = new Set([...features, ...existFeatures]);
const featureOverlap = allFeatures.size > 0 ? sharedFeatures.length / allFeatures.size : 0;

// Sentiment match on shared features
let sentimentMatch = 0;
if (sharedFeatures.length > 0) {
  const matches = sharedFeatures.filter(f => sentiments[f] === existSentiments[f]);
  sentimentMatch = matches.length / sharedFeatures.length;
}

// Week proximity (1.0 if same week, 0.0 at 4+ week gap)
const wDist = weekDistance(week, existing.week);
const weekProximity = Math.max(0, 1 - wDist / 4);

let edgeWeight = (featureOverlap * 0.5) + (sentimentMatch * 0.3) + (weekProximity * 0.2);`,
    },
    architecture: [
      "Collecting: demo shop pages send reviews to the server.",
      "Cleaning: translation, then filters for copies and spam.",
      "Understanding: features and mood per review, linked in a graph.",
      "Dashboard: trends, alerts, the graph itself and a PDF report.",
    ],
    outcomes: [
      "A product team can see whether a complaint belongs to one delivery or to the design.",
      "Top 12 finalist at Hack Malenadu ’26.",
    ],
    githubUrl: "https://github.com/piyushshukla11/PRISM2",
    featured: true,
  },
  {
    id: "ulpin-cadastre",
    title: "3D ULPIN",
    subtitle: "An ID for every flat, with checks that admit what they cannot know",
    category: "systems",
    team: true,
    tags: ["Python", "CesiumJS", "FastAPI", "React", "Three.js", "OpenDroneMap", "LADM / ISO 19152"],
    summary: "India numbers every plot of land, but not the flats stacked on it. This research prototype proposes an ID for each flat, floor and tunnel, and checks a building against its plan with three answers: pass, fail, or cannot tell.",
    problemStatement: "Every survey has an error. Most tools ignore it and answer yes or no, so an honest building can be accused and a real violation can slip through. The IDs here are proposals of a student project. They are not official ULPINs and say nothing about ownership.",
    technicalDeepDive: [
      "Each check uses the error of the survey. It answers UNVERIFIABLE when the evidence is too weak, and says which violation it could have proven.",
      "A key computed from the shape of a flat recognises the same flat in a later, slightly different survey.",
      "Two small models suggest which rooms form a flat. A person has to approve the result by name.",
      "Drone photos become 3D buildings with OpenDroneMap, and a globe shows every floor as its own object.",
    ],
    challengesSolved: [
      "False accusations: at most 6.0% of simulated surveys accuse a building that keeps the limit, against up to 100% with fixed limits.",
      "Stable keys: 86.5% of keys survive a new survey with a 5 cm error. With rounded coordinates it is 0.04%.",
      "Known limit: nothing has been measured on an Indian building with known truth yet, because no open data exists.",
    ],
    metrics: [
      { label: "Flats found from rooms", value: "93.0%" },
      { label: "Tested on", value: "10,066 Swiss flats" },
      { label: "Best simple rule", value: "54.3%" },
      { label: "Experiments", value: "12, repeatable" },
    ],
    codeHighlight: {
      language: "python",
      filename: "backend/ulpin3d/validation/decision.py",
      url: "https://github.com/piyushshukla11/3D_ULPIN/blob/82a12a26933ff957fae7b86724b1e8cd6cf46f7f/backend/ulpin3d/validation/decision.py#L73-L79",
      snippet: `provable = smallest_provable(sigma, p_fail)
if p_met >= p_pass:
    return Decision("PASS", p_met, value, limit, sigma, provable, None, f"The rule is met with {_percent(p_met)} probability.")
if p_broken >= 1 - p_fail:
    return Decision("FAIL", p_met, value, limit, sigma, provable, None,
                    f"The rule is broken with {_percent(p_broken)} probability.")
return Decision("UNVERIFIABLE", p_met, value, limit, sigma, provable, needed, "The evidence cannot tell.")`,
    },
    architecture: [
      "Evidence: plans, drone photos and scans, each with its source and error.",
      "Identity: rooms become flats, and each flat gets an ID and a key.",
      "Checks: data, geometry, overlaps, plan against survey, and rights.",
      "Registry: versions with a log that shows tampering, and export to CityJSON, IFC and LADM classes.",
    ],
    outcomes: [
      "Anyone can repeat all twelve experiments with one command, and CI compares the published numbers with the results.",
      "Built for Smart India Hackathon 2026 (SIH26011).",
    ],
    githubUrl: "https://github.com/piyushshukla11/3D_ULPIN",
    featured: true,
  },
  {
    id: "prospectusiq",
    title: "ProspectusIQ",
    subtitle: "AI drafts an IPO document, fixed rules check it, and people sign it",
    category: "ai",
    team: true,
    tags: ["Node.js", "TypeScript", "Python", "FastAPI", "React", "SQLite"],
    summary: "Helps small companies draft the offer document for an IPO. An AI writes the text, but fixed rules based on SEBI regulations and a human reviewer decide what gets through.",
    problemStatement: "An offer document has to follow strict rules, and a made-up figure in it is a legal problem. That makes an AI model on its own the wrong tool: it writes well, but nobody can rely on it.",
    technicalDeepDive: [
      "Rules run before the AI does. Missing fields, percentages that do not add up to 100 and too few years of accounts stop a section early.",
      "One model writes the disclosure. A second one, a cross-encoder, looks for missing clauses and claims without numbers.",
      "The AI can never submit the document. A reviewer settles each flag, edits the text and signs.",
    ],
    challengesSolved: [
      "Clear reasons: a flag carries its severity and, where one applies, the clause behind it.",
      "Separate jobs: the model that writes is not the one that checks.",
    ],
    metrics: [
      { label: "Models", value: "1 writes, 1 checks" },
      { label: "Rules", value: "Run before the AI" },
      { label: "Final say", value: "A person" },
      { label: "Flag levels", value: "3" },
    ],
    codeHighlight: {
      language: "typescript",
      filename: "backend/src/rules/validateSection.ts",
      url: "https://github.com/piyushshukla11/ProspectusIQ/blob/8737faa8936142855e6a10678ca86d77fab1c00f/backend/src/rules/validateSection.ts#L55-L69",
      snippet: `if (sectionKey === 'CH_04') {
  // Objects of Issue: fund use percentages must sum to 100
  const allocations = variables['fund_allocations'] as Record<string, number> | undefined;
  if (allocations) {
    const total = Object.values(allocations).reduce((a, b) => a + b, 0);
    if (Math.abs(total - 100) > 0.01) {
      flags.push({
        type: 'FUND_ALLOCATION_MISMATCH',
        severity: 'CRITICAL',
        description: \`Fund allocation percentages sum to \${total.toFixed(2)}% — must equal 100%.\`,
        clause_reference: 'SEBI ICDR 2018, Schedule VI, Clause 4.1',
      });
    }
  }
}`,
    },
    architecture: [
      "Rules engine: checks the facts of each section before any text is written.",
      "AI engine: a generator and a separate verifier.",
      "Workbench: where reviewers settle flags, edit and sign.",
      "Record: who changed what, and when.",
    ],
    outcomes: ["Nothing the AI writes counts until the rules and a person have passed it."],
    githubUrl: "https://github.com/piyushshukla11/ProspectusIQ",
    featured: true,
  },
  {
    id: "sonar-rag",
    title: "SONAR: Ask by Voice",
    subtitle: "Spoken questions, answered only from sources it can show",
    category: "ai",
    team: true,
    tags: ["Python", "FastAPI", "Sarvam AI", "FAISS", "BM25", "Groq"],
    summary: "You ask a question out loud, and it answers from a set of documents. If the documents do not hold the answer, it says so.",
    problemStatement: "A voice assistant chains several slow steps, and a confident wrong answer is worse out loud than on a screen. It has to be quick, and it has to know when to stay quiet.",
    technicalDeepDive: [
      "Sarvam AI turns speech into text. Short network failures are retried, wrong requests are not.",
      "Search combines meaning (FAISS) with exact words (BM25) over 7,651 passages.",
      "Checks run before and after the language model: on the question, on whether enough was found, and on whether the answer is backed by it.",
      "Each stage reports its own time, so the slow one is easy to spot.",
    ],
    challengesSolved: [
      "Made-up answers: the answer is compared with the sources word by word. Without enough overlap it is refused.",
      "Messy text: some passages had up to 1,400 words without a full stop, so passages now have a hard size limit.",
    ],
    metrics: [
      { label: "Passages searched", value: "7,651" },
      { label: "Search", value: "Meaning + words" },
      { label: "Test questions", value: "345" },
      { label: "Checks", value: "Before and after" },
    ],
    codeHighlight: {
      language: "python",
      filename: "app/stt/sarvam_client.py",
      url: "https://github.com/piyushshukla11/rag-goa-2026/blob/e9e0390ae9a012b19b2426b301d9c9e1360b55d9/app/stt/sarvam_client.py#L122-L131",
      snippet: `if code in (400, 401, 403, 422):
    raise SarvamSTTError(
        f"Sarvam API returned non-retryable error {code}: {body}"
    )
if code == 429 or code >= 500:
    raise SarvamTransientError(
        f"Sarvam API returned retryable error {code}: {body}"
    )
# Any other unexpected code
raise SarvamSTTError(f"Sarvam API returned unexpected status {code}: {body}")`,
    },
    architecture: [
      "Voice: the browser records, Sarvam AI writes it down.",
      "Search: the best passages by meaning and by words.",
      "Answer: a language model that sees only those passages.",
      "Checks: refuses when the sources do not support the answer.",
    ],
    outcomes: [
      "Built by a team for Goa Hackathon 2026.",
      "On 345 labelled questions, the right passage is among the first five 51% of the time, which leaves clear room to improve.",
    ],
    githubUrl: "https://github.com/piyushshukla11/rag-goa-2026",
    featured: true,
  },
  {
    id: "mistakememo",
    title: "MistakeMemo",
    subtitle: "Remembers what you already tried while debugging",
    category: "systems",
    team: true,
    tags: ["Python", "FastAPI", "SQLite", "TypeScript", "VS Code Extension", "Gemini API"],
    summary: "A VS Code extension notes what was tried during debugging, what failed and what worked. When a similar error returns, it finds the earlier case and hands it to your AI assistant.",
    problemStatement: "A long debugging session ends, and so does the memory of it. Next month the same error returns, and both the developer and the AI assistant try the same wrong fixes again.",
    technicalDeepDive: [
      "The extension watches test runs, saved files and error messages, and only while capture is switched on.",
      "A session becomes a short record: symptoms, failed attempts, the fix and the lesson.",
      "Old cases are ranked by six signals, among them meaning, error codes and framework, and the breakdown is shown.",
      "The report for the AI assistant is built from a fixed template, so it works without a network.",
    ],
    challengesSolved: [
      "Weak matches: a case below the threshold is not shown at all.",
      "No model available: both extraction and search have a simpler fallback.",
    ],
    metrics: [
      { label: "Ranking signals", value: "6" },
      { label: "Storage", value: "SQLite, on your machine" },
      { label: "Editor", value: "VS Code" },
      { label: "Report", value: "Works offline" },
    ],
    codeHighlight: {
      language: "python",
      filename: "backend/retrieval/scoring.py",
      url: "https://github.com/piyushshukla11/DevcrestHack/blob/82cfd9a8be1d084fd42160b1390a05a0f4051d1c/backend/retrieval/scoring.py#L142-L152",
      snippet: `score = (
    0.45 * semantic
    + 0.15 * error_match
    + 0.15 * framework_match
    + 0.05 * language_match
    + 0.10 * pattern_overlap
    + 0.10 * symptom_overlap
)

if score < threshold:
    continue`,
    },
    architecture: [
      "Extension: records tests, saves and errors in VS Code.",
      "Extraction: turns a session into one clear record.",
      "Memory: SQLite with text search and embeddings.",
      "Report: the best earlier cases, ready to paste into an assistant.",
    ],
    outcomes: ["Built by a team for the Devcrest Hackathon."],
    githubUrl: "https://github.com/piyushshukla11/DevcrestHack",
    featured: true,
  },
  {
    id: "highway-compliance",
    title: "Highway Route Compliance",
    subtitle: "Design for tolls charged by distance, checked by camera and RFID",
    category: "systems",
    status: "design",
    tags: ["System design", "Requirements", "Computer vision", "FASTag RFID"],
    summary: "A design study, not a finished system. It describes how number plate cameras and FASTag readers could work together to charge tolls by distance and notice vehicles that dodge them.",
    problemStatement: "Fixed toll plazas cause queues, and drivers can dodge them by leaving the highway early or using a tag for a smaller vehicle. Comparing two independent sources, the plate and the tag, would make both easier to notice.",
    technicalDeepDive: [
      "12 requirements, each with conditions that can be tested.",
      "A design in three layers: devices at the road, processing, and the action that follows.",
      "31 properties the finished system would have to keep, written so that they can become automatic tests.",
    ],
    challengesSolved: [
      "Doubt: a reading with less than 80% confidence goes to a person instead of causing a fine.",
      "Exemptions: rules for emergency and exempt vehicles come before any penalty.",
    ],
    metrics: [
      { label: "Stage", value: "Design only" },
      { label: "Requirements", value: "12" },
      { label: "Testable properties", value: "31" },
      { label: "Plate reading target", value: "95% or more" },
    ],
    architecture: [
      "Road: cameras and FASTag readers at each plaza.",
      "Processing: plate and tag are compared, then the route and distance are worked out.",
      "Rules: toll, exemptions and law.",
      "Action: alerts and notices on a dashboard.",
    ],
    outcomes: ["A complete set of requirements and a design that a team could start building from."],
    githubUrl: "https://github.com/piyushshukla11/Automated-Highway-Route-Compliance-System",
    featured: true,
  },
  {
    id: "cpulse-tracker",
    title: "CPulse",
    subtitle: "Codeforces and LeetCode progress on one page",
    category: "systems",
    team: true,
    tags: ["TypeScript", "Node.js", "Express", "MongoDB", "React"],
    summary: "Brings competitive programming profiles from Codeforces and LeetCode together, with a rating history and a shared leaderboard. An early version built by a small team.",
    problemStatement: "Each platform keeps its own rating and its own history. Comparing progress with friends means opening several tabs and doing the sums yourself.",
    technicalDeepDive: [
      "A small service per platform turns its answer into one common format.",
      "Profiles are kept in MongoDB, so a second visit does not ask the platform again.",
      "A Codeforces leaderboard, and a combined one with LeetCode.",
    ],
    challengesSolved: [
      "Different data: a Codeforces rating and a LeetCode count are not the same thing, so each keeps its own field.",
    ],
    metrics: [
      { label: "Platforms", value: "2" },
      { label: "Server", value: "Express" },
      { label: "Storage", value: "MongoDB" },
      { label: "Stage", value: "Early version" },
    ],
    codeHighlight: {
      language: "typescript",
      filename: "src/services/codeforces.ts",
      url: "https://github.com/piyushshukla11/CPulse-Tracker/blob/04af5ec3e632d160e178098f6faa8e75959a82e9/src/services/codeforces.ts#L17-L26",
      snippet: `const ratingRes = await axios.get(
  \`https://codeforces.com/api/user.rating?handle=\${handle}\`
);

const history: GrowthPoint[] = ratingRes.data.result.map((item: any) => ({
  date: new Date(item.ratingUpdateTimeSeconds * 1000)
    .toISOString()
    .split("T")[0],
  score: item.newRating,
}));`,
    },
    architecture: [
      "Services: one per platform, all with the same output.",
      "Storage: one profile per person and platform.",
      "API: profile history and leaderboards.",
      "Web page: search, growth chart and leaderboard.",
    ],
    outcomes: ["One search shows a person's rating history without an account."],
    githubUrl: "https://github.com/piyushshukla11/CPulse-Tracker",
    featured: true,
  },
];

export function getProject(id: string): PortfolioProject | undefined {
  return featuredProjects.find((p) => p.id === id);
}

export function getAllProjects(): PortfolioProject[] {
  return featuredProjects;
}

/** "Team project", "Design study" or "Personal project", for cards and headers. */
export function projectKind(project: PortfolioProject): string {
  if (project.status === "design") return "Design study";
  return project.team ? "Team project" : "Personal project";
}
