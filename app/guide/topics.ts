export interface GuideTopic {
  id: string;
  title: string;
  keywords?: string;
  simple: string[];
  technical: string[];
  examples?: { id: string; title: string; simple: string; technical: string }[];
  files?: { manager: string; names: string[]; technical: string }[];
  link?: { href: string; label: string };
}

export const topics: GuideTopic[] = [
  {
    id: "files", title: "Which file should I scan?",
    keywords: "lockfile package manager monorepo nested workspace project folder selection",
    simple: [
      "For an npm app, choose package-lock.json or npm-shrinkwrap.json. The package.json lists requested dependencies. The lockfile records the exact versions KAVACH checks.",
      "If the folder picker finds both frontend/package-lock.json and backend/package-lock.json, choose the file for the app you want to check. Scan each separately if you need reports for both.",
      "If several apps share one lockfile at the repository root, scan that file. The report can include packages from multiple apps.",
    ],
    technical: [
      "Use package-lock.json or npm-shrinkwrap.json for npm’s resolved dependency tree. For a workspace with a shared tree, select the repository-root lockfile and choose the affected workspace when configuring a trial. For independently installed subprojects, select each subproject’s own lockfile.",
      "Match the selected file to the package manager and version below. Read any incomplete coverage notes before relying on the result.",
    ],
    files: [
      { manager: "npm", names: ["package-lock.json", "npm-shrinkwrap.json"], technical: "Lockfile versions 2 and 3." },
      { manager: "pnpm", names: ["pnpm-lock.yaml"], technical: "Formats 5.3, 5.4, 6.0, 6.1, 9.0 and 13.0. Uses exact npm coordinates from the packages table. Select the shared root lockfile for a workspace." },
      { manager: "Yarn", names: ["yarn.lock"], technical: "Classic v1 and Berry metadata versions 4, 5, 6, 8 and 10. Uses supported npm resolutions." },
      { manager: "Bun", names: ["bun.lock", "bun.lockb"], technical: "Text versions 0–2 and binary format 2. Uses supported npm registry pins." },
      { manager: "Deno", names: ["deno.lock"], technical: "Versions 4 and 5, npm entries only." },
      { manager: "pip or Pipenv", names: ["requirements.txt", "requirements-dev.txt", "requirements-test.txt", "requirements-prod.txt", "requirements-ci.txt", "Pipfile.lock"], technical: "Use exact pins in requirements files. Pipenv reads locked packages." },
      { manager: "Python standard lockfile", names: ["pylock.toml", "pylock.<name>.toml"], technical: "Format 1.0. Scans exact public PyPI pins across recorded environments. Environment markers are not evaluated." },
      { manager: "Poetry", names: ["poetry.lock"], technical: "Formats 2.0 and 2.1. Scans exact PyPI pins across groups." },
      { manager: "uv", names: ["uv.lock"], technical: "Format 1. Scans exact public PyPI pins across recorded environments." },
      { manager: "Cargo", names: ["Cargo.lock"], technical: "Versions 3 and 4, crates.io packages." },
      { manager: "Go modules", names: ["go.sum"], technical: "May contain retained versions that the current build no longer selects." },
      { manager: "NuGet", names: ["packages.lock.json"], technical: "Lockfile versions 1 and 2." },
      { manager: "Composer", names: ["composer.lock"], technical: "Locked Packagist package coordinates." },
      { manager: "Bundler", names: ["Gemfile.lock", "gems.locked"], technical: "Supported RubyGems registry entries." },
      { manager: "Gradle", names: ["gradle.lockfile", "buildscript-gradle.lockfile"], technical: "Exact Maven coordinates checked as Maven Central artifacts." },
    ],
    link: { href: "/#project-scan-title", label: "Choose a scan file" },
  },
  {
    id: "scan", title: "Scan a file or folder",
    keywords: "upload project label lockfile npm PyPI Rust Go Cargo NuGet Composer Yarn Gradle Deno Ruby Pipenv",
    simple: ["Choose Dependency file if you already have a lockfile, or Project folder to let KAVACH find supported files inside it. Pick the file you want checked, give the scan a recognizable label, and choose Scan project.", "A scan checks for known problems in the dependency versions listed in that file. It saves a report on this machine."],
    technical: ["Folder selection discovers supported manifests and lockfiles and scans the selected file. The scanner reads the file without installing dependencies or executing project code.", "Results cover the versions represented in the input. Some inputs, such as exact-pin requirements or go.sum, may omit resolved dependencies or include retained versions."],
    link: { href: "/#project-scan-title", label: "Open the scan form" },
  },
  {
    id: "advisories", title: "Advisory sources and offline scans",
    keywords: "incomplete clean OSV registry cache archive local database refresh offline",
    simple: ["An incomplete scan means KAVACH could not check everything against current advisory data. Review any findings it could recover and try again when the provider is reachable.", "Update local database refreshes what KAVACH knows about the selected dependency file. The Go offline option uses a separate downloaded advisory archive."],
    technical: ["KAVACH queries OSV.dev with package coordinates. npm scans can fall back to the npm Registry. The local cache stores exact package/version results, and cached-only results stay incomplete because the data can be stale.", "Automatic refresh attempts update previously cached coordinates. The optional Go archive is installed with npm run db:go. Use the report’s data source and timestamp to interpret coverage."],
  },
  {
    id: "findings", title: "Read and export findings",
    keywords: "simple detailed technical PR draft status clean dependencies transitive parent CVE",
    simple: ["Simple tells you what needs attention. Detailed explains what to try. Technical shows the supporting records. Export PR draft gives a maintainer a written proposal to review.", "If another package brings in the affected dependency, look for a parent upgrade. Review the proposed change and run a trial before adopting it."],
    technical: ["Use the installed version, dependency relationship, advisory identifiers and source, and dependency chain to scope a fix. Compare the resolved lockfile after the upgrade to verify a transitive finding cleared.", "A clean scan means no known advisories matched the coordinates checked. Incomplete coverage and untested application behavior are recorded separately."],
    link: { href: "/#findings", label: "Open findings" },
  },
  {
    id: "trial", title: "Run before-and-after checks",
    keywords: "Docker GitHub Actions GitLab CI project tests build browser smoke API integration required checks suggested checks approval",
    simple: ["Open a saved scan and read Available checks for this project. The dashboard explains which scans can start a Docker or GitHub Actions trial. Approve the run after reviewing the dependency, version, and checks.", "Use What would change this verdict? to review or edit a suggested check. Pick a real action your project needs to keep working, such as opening its sign-in form."],
    technical: ["Use a matching lockfile and the same named checks for baseline and candidate. Local Docker trials use a disposable environment. Hosted trials require the workflow, matching repository ref, and access to its run and artifacts.", "A build checks compilation. Browser, API, and required project checks add targeted behavior coverage where supported. Use npm run trial:paired for supplied pnpm, Bun text, uv, Poetry, or standard Python lockfiles and the same route on two running deployments."],
    link: { href: "/history", label: "Open a saved scan to start" },
  },
  {
    id: "verdict", title: "Understand the upgrade verdict",
    keywords: "ready for review regression detected inconclusive baseline pass fail exact installed advisory diff compatibility percentage",
    simple: ["Ready for review means the recorded checks passed within their stated scope. Check advisory clearance separately and review any checks that did not run before deciding whether to merge.", "Regression detected means a check worked before the upgrade and failed afterward. Inconclusive means the evidence is missing, the setup failed, or the baseline needs attention.", "In the offline example, choose minimatch 3.1.5 and select Reveal check and verdict. The project list opened before and after, and the recording shows that three advisories cleared."],
    technical: ["Use What this trial verified to see each phase, including checks marked Not run. A required check needs a passing result in both phases for Ready for review. A build-only trial can be Ready for review. Check the resolved version, advisory comparison, and dependency diff separately, and note which checks were skipped or unavailable.", "Use the first failed step to distinguish environment setup, baseline failure, and candidate regression. Open Advanced for the historical estimate, its sample count, and the rules used to match earlier upgrades. A rate requires passing project tests and enough recorded outcomes."],
    link: { href: "/demo/candidates?mode=replay", label: "See a recorded verdict" },
  },
  {
    id: "decision", title: "Make the upgrade decision",
    keywords: "upgrade decision example remaining advisory sign-in regression hold merge",
    simple: ["These two examples show how to decide when the security result and the project checks tell different stories."],
    technical: ["Compare advisory results for the installed version with baseline and candidate check outcomes. This evidence supports two separate claims: whether the fix cleared the target advisory and whether the checked behavior still works."],
    examples: [
      {
        id: "advisory-remains", title: "The build passes and an advisory remains",
        simple: "The upgraded app builds, but the known security issue is still present. Treat this as a build that passed. Look for a different version or an update to the package that brings in the affected dependency.",
        technical: "Verify the exact installed version and advisory ID against the candidate lockfile. If a transitive copy remains affected, trace its parent chain, try a targeted parent upgrade, and rescan before claiming clearance.",
      },
      {
        id: "sign-in-regression", title: "The advisory clears and sign-in breaks",
        simple: "The security issue cleared, but users could sign in before the upgrade and cannot afterward. Hold this upgrade. Try another version or fix the sign-in problem and run both checks again.",
        technical: "Use the matching baseline and candidate runs to confirm the same sign-in check passed before and failed after. Review the first failing assertion and dependency diff, then verify advisory clearance and rerun the same check for the revised candidate.",
      },
    ],
    link: { href: "/demo/candidates?mode=replay", label: "Compare outcomes in the offline replay" },
  },
  {
    id: "trial-shortcuts", title: "Dashboard trial shortcuts and bundled examples",
    keywords: "deployment smoke evidence view saved CLI trial pick an upgrade open upgrade demo open regression demo sidebar",
    simple: [
      "The two shortcuts above Bundled examples open evidence saved on this machine. The three links inside Bundled examples let you explore KAVACH’s sample upgrades.",
      "Try Pick an upgrade for an example you can open immediately. The other demo pages can be empty on a fresh checkout until their local reports have been generated.",
    ],
    technical: [
      "Deployment smoke evidence opens the latest local comparison saved by verify:deployment --save. It reports matched response text and HTTP outcomes for the selected route. View saved CLI trial opens the latest project-trial CLI summary with its recorded check outcomes.",
      "Pick an upgrade supports bundled offline replay and a locally recorded comparison. Generate the other two fixture reports with npm run trial and npm run demo:regression. Those reports describe controlled fixtures.",
    ],
    link: { href: "/#dashboard-trial-shortcuts", label: "Find the shortcuts on the dashboard" },
  },
  {
    id: "compare", title: "Compare candidates and bundled demos",
    keywords: "ranking smallest verified upgrade fixture replay regression screenshot local recording lodash try demo",
    simple: ["Use Try a recorded upgrade at the top of the dashboard to open the bundled replay directly. Pick an upgrade lets you choose a candidate and reveal what happened to the same project check before and after. Offline replay shows recorded fixture evidence immediately. Reveal a verdict to download its sample Markdown report.", "Open upgrade demo shows a saved controlled upgrade. Open regression demo shows a saved example of a check breaking. Those two pages can be empty until their local demos have run."],
    technical: ["Real-project comparison ranks verified candidates against a common baseline and checks. Review advisory clearance, dependency change size, and side-by-side regression evidence before choosing.", "Replay comes from a bundled recording. Generate local fixture reports with npm run trial and npm run demo:regression. Use npm run demo:candidates for a fresh local candidate recording."],
    link: { href: "/demo/candidates?mode=replay", label: "Open offline replay" },
  },
  {
    id: "history", title: "Find, download, or delete saved reports",
    keywords: "history refresh restart machine PDF DOCX Markdown JSON GitLab import report proposal diff export",
    simple: ["In History, choose All saved results and find your project. Open the saved trial with the version change you want, such as a GitHub Actions or Local trial entry. On its report, choose Markdown, PDF, Word, or JSON under Download report.", "Offline replay is a read-only example. To download evidence for your own upgrade, first run a trial or import a supported result so it appears in History.", "Use the delete controls to remove a specific result, project group, or all saved history."],
    technical: ["Use All saved results and select the run that matches the package and target version. Opening the Scan entry or Export PR draft provides scan evidence. The saved trial’s Download report provides upgrade evidence, including the recorded verdict, checks, and advisory comparison where available.", "History stores reports across refreshes and restarts. For GitLab imports, include the provenance and dependency diff when available, and review the source, pipeline, and job details before relying on the result."],
    link: { href: "/history", label: "Open local History" },
  },
  {
    id: "privacy", title: "What stays local and what goes online",
    keywords: "privacy local storage history network upload lockfile source logs report export OSV GitHub Actions Docker",
    simple: [
      "For a local scan, the dependency file and saved report stay on this machine. KAVACH sends the package names and versions it checks to advisory services. Downloaded reports can be shared if you choose to share them.",
      "Local Docker checks run on your machine and may download packages. An approved GitHub Actions trial runs on GitHub against the repository and branch you select. Its logs and artifacts follow that repository’s access and retention settings.",
    ],
    technical: [
      "Advisory requests send package coordinates, including the ecosystem, name, and version, to OSV.dev. npm lookups can fall back to the npm Registry. The dashboard writes scan reports and cache entries to local storage on disk.",
      "The local trial runs in a disposable Docker environment and can access package registries. A hosted dispatch sends selected trial inputs to the repository workflow, which checks out the selected ref and can produce logs, lockfiles, and check artifacts. KAVACH stores imported evidence locally. Review report contents before sharing.",
    ],
  },
  {
    id: "troubleshooting", title: "Troubleshoot missing results",
    keywords: "empty dashboard no audit report missing trial setup failed percentage pending",
    simple: [
      "If the dashboard is empty after a restart, look in History for saved scans. If a bundled demo says there is no local recording, use Offline replay to see the packaged example.",
      "If a trial stopped before running checks, open the first failed step. Resolve the setup or baseline issue and rerun the trial. If the percentage is pending, use the named checks and verdict to understand the evidence you have.",
    ],
    technical: [
      "An empty dashboard reflects the current server session. Saved reports can still be opened by scan ID. A missing recorded demo means the corresponding local fixture report is unavailable.",
      "Use the first failed step to distinguish environment initialization, dependency installation, baseline checks, and candidate checks. Inspect the runner logs for hosted trials and compare the lockfile fingerprint when a scan and target do not match.",
    ],
  },
  {
    id: "glossary", title: "Glossary",
    keywords: "lockfile manifest CVE GHSA OSV direct transitive resolved version baseline candidate smoke check regression fixture provenance",
    simple: [
      "Lockfile. A record of exact dependency versions. A manifest describes which packages your project requests.",
      "Advisory. A published notice about a known security problem. CVE and GHSA are identifiers you can use to look it up.",
      "Direct and transitive dependencies. A direct dependency is one your project requests. A transitive dependency comes in through another package.",
      "Baseline and candidate. The baseline is what you started with. The candidate is the upgrade you are trying.",
      "Smoke check and regression. A smoke check tries a small, important part of the project. A regression is a check that worked before the change and fails afterward.",
      "Dependency diff and provenance. A diff shows what changed. Provenance records where the evidence came from.",
    ],
    technical: [
      "Lockfile and resolved version. A supported lockfile supplies the package coordinates KAVACH checks. The resolved version is the version actually selected by the package manager, which can differ from a manifest’s requested range.",
      "Advisory. A provider record linking known issues to affected versions. CVE and GHSA identifiers can refer to the same issue. OSV is one source KAVACH queries.",
      "Direct and transitive dependencies. A direct dependency is declared by the project or selected workspace. A transitive dependency is reached through a dependency chain and may require upgrading its parent.",
      "Baseline and candidate. Compare the original and upgraded dependency trees using equivalent inputs and the same named checks.",
      "Smoke check and regression. A smoke check is a narrow assertion of runtime behavior. A passing baseline and failing candidate establish a regression for the behavior exercised by that check.",
      "Dependency diff and provenance. A dependency diff compares resolved trees. Provenance identifies the evidence source, such as the repository, commit, and CI run.",
    ],
  },
];
