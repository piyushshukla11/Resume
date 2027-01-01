// Compares every code snippet on the project pages with the file it links to.
// Needs a network connection: npm run check:snippets
import { featuredProjects } from "../lib/projects.ts";

const dedent = (text) => {
  const lines = text.split("\n");
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.match(/^\s*/)[0].length));
  return lines.map((line) => line.slice(indent)).join("\n").trimEnd();
};

let failed = 0;
for (const { id, codeHighlight: code } of featuredProjects) {
  if (!code) {
    console.log(`-    ${id}: no snippet`);
    continue;
  }
  const match = code.url.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([0-9a-f]{40})\/(.+)#L(\d+)-L(\d+)$/);
  let problem = match ? "" : "the link does not point to exact lines of a commit";
  if (match) {
    const [, repo, commit, path, from, to] = match;
    if (path !== code.filename) problem = `the page says ${code.filename}, the link says ${path}`;
    const response = await fetch(`https://raw.githubusercontent.com/${repo}/${commit}/${path}`);
    if (!response.ok) problem = `GitHub answered ${response.status}`;
    else {
      const lines = (await response.text()).split("\n").slice(Number(from) - 1, Number(to));
      if (dedent(lines.join("\n")) !== code.snippet) problem = "the text differs from the repository";
    }
  }
  if (problem) failed += 1;
  console.log(`${problem ? "FAIL" : "ok  "} ${id}: ${problem || `${code.filename} L${match[4]}-L${match[5]}`}`);
}
process.exit(failed ? 1 : 0);
