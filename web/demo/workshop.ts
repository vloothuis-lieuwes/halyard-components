/** A small in-memory server for the workshop example. All views use the normal registry. */
import type { Action, Block, Markup, Page, Submit } from "@sourcehaven/halyard";
import { Renderers } from "@sourcehaven/halyard/lit";
import "@sourcehaven/halyard/lit/app";
import { registerComponents, T, INPUT_RADIO, type Step } from "../src/index";
import "../src/style.css";
import { pickTheme } from "./pick-theme";

pickTheme({ fromURL: true });

const groups = [
  { id: "briefs", label: "Clearer briefs" },
  { id: "reviews", label: "Faster reviews" },
  { id: "handoffs", label: "Better handoffs" },
];
const notes = [
  { id: "a", label: "Start each project with one clear goal.", destination: "briefs", by: "Anne" },
  { id: "b", label: "Reserve time for feedback every Thursday.", destination: "reviews" },
  { id: "c", label: "Include a checklist with each handoff.", destination: "handoffs" },
  { id: "d", label: "Name one owner for each decision.", destination: "" },
];
const levels = ["Low", "Medium", "High"];
const cells = levels.toReversed().flatMap((impact, i) => levels.map((effort, j) => ({
  id: j + "-" + (2 - i), label: effort + " · " + impact,
  tone: j + i < 2 ? "success" : j + i === 2 ? "warning" : "danger",
})));
const goals = groups.map((g, i) => ({
  ...g, destination: ["1-2", "0-1", ""][i]!, mine: "",
  votes: [["1-2", "2-2"], ["0-1", "1-1"], ["2-1", "2-2"]][i]!,
}));
const diagram = {
  nodes: [
    { id: "team", label: "Project team", detail: "Draft" },
    { id: "review", label: "Peer review", detail: "Feedback" },
    { id: "release", label: "Release", detail: "Publish" },
    { id: "partner", label: "Partner", detail: "Approval", region: "External" },
  ],
  edges: [
    { from: "team", to: "review", label: "Proposal" },
    { from: "review", to: "release", label: "Approved draft" },
    { from: "review", to: "partner", label: "Preview" },
  ],
};
const tasks = [
  { id: "m1", label: "Create a brief template.", destination: "briefs", by: "Anne" },
  { id: "m2", label: "Schedule a weekly review.", destination: "", by: "Sanne" },
];
const rounds = ["Discuss", "Map the process", "Collect ideas", "Group ideas", "Prioritize", "Plan actions"];
const paths = ["/discuss", "/process", "/ideas", "/clusters", "/matrix", "/tasks"];
let version = 1;

function page(path: string): Page {
  const index = Math.max(0, paths.indexOf(path));
  const summary = path === "/summary";
  const phase = summary ? 2 : path === "/start" ? 0 : 1;
  const step = (label: string, path: string, n: number, current: number): Step =>
    ({ label, path, state: n === current ? "current" : n < current ? "done" : "todo" });
  const phases = ["Prepare", "Workshop", "Follow up"].map((label, i) =>
    step(label, ["/start", paths[0]!, "/summary"][i]!, i, phase));
  const steps = phase === 1 ? rounds.map((s, i) => step(s, paths[i]!, i, index)) :
    [step(summary ? "Summary" : "Set up", path, 0, 0)];
  const blocks: Block[] = [{ id: "nav", type: T.steps, label: "Phases", props: { phases, steps, numbered: true } }];
  const actions: Action[] = [];
  const markup: Markup[] = [];
  const text = (id: string, markdown: string) => blocks.push({ id, type: T.text, props: { markdown, text: markdown } });
  const graph = { id: "graph", type: T.diagram, label: "How does work reach release?", props: diagram };
  const items = goals.map((r) => ({ ...r, detail: notes.filter((n) => n.destination === r.id).map((n) => n.label).join("\n") }));
  const matrix = { id: "goals", type: T.matrix, label: "Which improvements should we prioritize?", props: {
    x: "Effort", y: "Impact", rows: levels.toReversed(), columns: levels, cells,
    items, total: 3, waiting: "Awaiting votes", move: summary ? "" : "place",
  } };
  const pool = { id: "tasks", type: T.clusters, label: "Which goal does each action support?", props: {
    groups, pool: true, waiting: "Unassigned", items: tasks, move: summary ? "" : "place",
  } };
  if (summary) {
    text("summary", "## Workshop summary\n\n" + notes.length + " ideas · " + goals.filter((r) => r.destination).length + " goals placed");
    blocks.push(matrix, pool, graph);
  } else if (phase === 0) {
    text("intro", "## Team retrospective\n\nReview how the team works and choose one improvement to try next.");
    blocks.push({ id: "join", type: T.qr, label: "Scan to open the workshop",
      props: { value: new URL("#/discuss", location.href).href } });
    blocks.push(graph);
  } else {
    const status = path === "/matrix" ? goals.filter((r) => r.destination).length + " of " + goals.length + " placed" :
      path === "/tasks" ? tasks.length + " tasks" : notes.length + " ideas";
    text("rail", "### Facilitator · Anne\n\n**" + rounds[index] + "**\n\n" + status + "\n\n**Agenda**\n\n" + rounds.map((s, i) => (i === index ? "**● " + s + "**" : (i < index ? "✓ " : "○ ") + s)).join("\n\n"));
    if (path === "/discuss") text("question", "## What slowed us down last week?\n\n**Think about a recent project.**\n\nWhere did we lose time between the first draft and release?");
    else if (path === "/process") blocks.push(graph);
    else if (path === "/tasks") blocks.push(pool);
    else if (path === "/matrix") blocks.push(matrix);
    else blocks.push({ id: "notes", type: T.clusters, label: path === "/ideas" ? "What would you change?" : "Which ideas belong together?",
      props: { groups: path === "/ideas" ? [] : groups, waiting: path === "/ideas" ? "Ideas" : "Ungrouped", items: notes, move: path === "/clusters" ? "place" : "" } });
    if (["/clusters", "/matrix", "/tasks"].includes(path)) {
      blocks[2]!.class = "sortable";
      actions.push({ id: "place", kind: "submit", label: "Move", scope: { level: "block", target: blocks[2]!.id } });
    }
    const goal = goals.find((r) => !r.mine && !r.destination) ?? goals.find((r) => !r.mine);
    const voting = path === "/matrix" && goal;
    const input = (id: string, label: string) => blocks.push({ id, label, type: "halyard.input@1", props: {
      name: id, required: true, input: voting ? INPUT_RADIO : "longtext",
      ...(voting ? { choices: levels.map((label, n) => ({ label, value: String(n) })) } : {}),
    } });
    if (path === "/matrix" && !goal) text("thanks", "### All goals rated\n\nThanks for voting.");
    else {
      if (voting) {
        input("effort", "How much effort will it take?");
        input("impact", "How much impact will it have?");
      } else input("note", path === "/process" ? "Which step is missing?" : path === "/tasks" ? "What action should we take?" :
        path === "/discuss" ? "What slowed you down?" : "What would you change?");
      markup.push({ id: "phone", kind: "halyard.form@1", parent: "panels", label: voting ? "Goal " + (goals.filter((r) => r.mine).length + 1) + " of " + goals.length + " · " + voting.label : "Participant · Sanne",
        start: blocks[3]!.id, end: blocks.at(-1)!.id });
      actions.push({ id: voting ? "vote-" + voting.id : "add", kind: "submit", scope: { level: "markup", target: "phone" },
        form: "phone", label: voting ? "Vote" : "Add note", weight: "main" });
    }
    markup.unshift({ id: "panels", kind: T.stack, props: { workshop: true }, start: "rail", end: blocks.at(-1)!.id });
  }
  if (!summary) actions.push({ id: "next", kind: "open", to: phase === 0 ? paths[0]! : paths[index + 1] ?? "/summary",
    label: "Next →", weight: "main", scope: { level: "page" } });
  return { halyard: "2.1", path, title: "Team workshop", lens: T.item, subject: "session", position: String(version), blocks, markup, actions, classes: { sortable: { actions: ["place"] } } };
}

function submit(s: Submit) {
  const v = s.values ?? {};
  if (s.action === "add" && typeof v.note === "string" && v.note.trim()) {
    (s.path === "/tasks" ? tasks : notes).push({ id: "note-" + version, label: v.note.trim(), by: "Sanne", destination: "" });
  } else if (s.action === "place") {
    const item = (s.subject === "notes" ? notes : s.subject === "tasks" ? tasks : goals).find((c) => c.id === v.item);
    const targets = s.subject === "goals" ? cells : groups;
    if (item && (v.destination === "" || targets.some((d) => d.id === v.destination))) item.destination = String(v.destination);
  } else {
    const goal = goals.find((r) => "vote-" + r.id === s.action);
    const id = v.effort + "-" + v.impact;
    if (goal && !goal.mine && cells.some((c) => c.id === id)) {
      goal.mine = id;
      goal.votes.push(id);
      if (!goal.destination) {
        const median = (axis: number) => goal.votes.map((vote) => vote.split("-")[axis]!).sort()[Math.floor(goal.votes.length / 2)];
        goal.destination = median(0) + "-" + median(1);
      }
    }
  }
  version++;
  return { outcome: "stored", frame: { position: String(version), page: page(s.path) } };
}

const app = document.querySelector("halyard-app")!;
app.renderers = registerComponents(new Renderers());
app.routing = "hash";
app.fetch = async (input, init) => {
  const url = new URL(String(input), location.href);
  switch (url.pathname) {
    case "/demo/shell": return Response.json({ halyard: "2.1", title: "Workshop", home: "/matrix", lang: "en" });
    case "/demo/page": return Response.json(page(url.searchParams.get("path") || "/matrix"));
    case "/demo/submit": return Response.json(submit(JSON.parse(String(init?.body)) as Submit));
    default: return new Response(null, { status: 204 });
  }
};
app.server = "/demo";
