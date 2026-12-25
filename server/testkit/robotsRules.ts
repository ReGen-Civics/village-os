/**
 * MAY A CRAWLER FETCH THIS ADDRESS? A reader of robots.txt, for tests only.
 *
 * The tests that hold robots.txt ask it a question a crawler asks: given the
 * file this village serves, may this address be fetched. Reading the file the
 * way a crawler does is what lets a test take a picture's address from a
 * served page and check it against the served rules, with no list typed twice.
 *
 * TWO WAYS OF READING, because crawlers differ:
 *   "longest"  the standard (RFC 9309): among the rules of the crawler's group
 *              whose path matches, the longest path decides, and Allow wins a
 *              tie. No matching rule means the address may be fetched.
 *   "first"    the first rule in the file that matches decides. Some crawlers
 *              read the file in order.
 * A file whose Allow lines are longer than the Disallow they sit inside, and
 * come before it, answers the same under both.
 *
 * The group is chosen as the standard says: the groups that name the crawler
 * (without regard to case), or else the groups for `*`. A path may carry `*`
 * for any run of characters and `$` for the end of the address.
 */

interface Rule {
  allow: boolean;
  path: string;
}

interface Group {
  agents: string[];
  rules: Rule[];
}

function groupsOf(robots: string): Group[] {
  const groups: Group[] = [];
  let naming = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      // Several User-agent lines in a row open one group together.
      if (!naming) groups.push({ agents: [], rules: [] });
      groups[groups.length - 1].agents.push(value.toLowerCase());
      naming = true;
    } else if (key === "allow" || key === "disallow") {
      naming = false;
      // A rule with no path matches nothing, and a rule before any group belongs to nobody.
      if (value && groups.length > 0) groups[groups.length - 1].rules.push({ allow: key === "allow", path: value });
    }
  }
  return groups;
}

function matches(path: string, address: string): boolean {
  const anchored = path.endsWith("$");
  const parts = (anchored ? path.slice(0, -1) : path).split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${parts.join(".*")}${anchored ? "$" : ""}`).test(address);
}

/**
 * Whether `agent` may fetch `address` (a path, with its query when it has one)
 * under this robots.txt.
 */
export function mayFetch(robots: string, address: string, agent = "*", reading: "longest" | "first" = "longest"): boolean {
  const groups = groupsOf(robots);
  const name = agent.toLowerCase();
  const named = name === "*" ? [] : groups.filter((g) => g.agents.some((a) => a !== "*" && name.includes(a)));
  const mine = named.length > 0 ? named : groups.filter((g) => g.agents.includes("*"));
  const hits = mine.flatMap((g) => g.rules).filter((rule) => matches(rule.path, address));
  if (hits.length === 0) return true;
  if (reading === "first") return hits[0].allow;
  return hits.reduce((best, rule) => (rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow) ? rule : best)).allow;
}
