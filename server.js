#!/usr/bin/env node
// zemina-mcp: an unofficial demo MCP server for ZemiNa (zemina.wagzak.io).
// It lets Claude, ChatGPT or any MCP client find the right free printable
// activity for a situation ("a rainy afternoon with two kids", "a first team
// meeting", "something calming before bed") and hand back the link in the
// user's language. Data comes only from ZemiNa's public llms.txt and pages.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(join(here, "data/catalog.json"), "utf8"));
const languages = JSON.parse(readFileSync(join(here, "data/languages.json"), "utf8"));

const CATEGORY = {
  talk: "conversation",
  discuss: "discussion",
  play: "game",
  self: "self-reflection",
  trace: "copywork (tracing / handwriting)",
  world: "learning about the world",
};
const FORMAT = { "카드": "cards", "페이퍼": "paper", "저널": "journal", "게임": "game", "필사": "copywork", "활동지": "worksheet" };

function players(ko) {
  // "1인+" -> {min:1,max:null}, "2–6인" -> {min:2,max:6}, "2인" -> {min:2,max:2}
  const m = ko.match(/(\d+)\s*(?:[–-]\s*(\d+))?\s*인\s*(\+)?/);
  if (!m) return { min: 1, max: null, label: ko };
  const min = Number(m[1]);
  const max = m[3] ? null : m[2] ? Number(m[2]) : min;
  const label = max === null ? `${min}+ people` : min === max ? `${min} ${min === 1 ? "person" : "people"}` : `${min}–${max} people`;
  return { min, max, label };
}

const activities = catalog.map((a) => {
  const p = players(a.players_ko || "");
  return {
    slug: a.slug,
    category: a.category,
    kind: CATEGORY[a.category] || a.category,
    format: FORMAT[a.format_ko] || a.format_ko,
    title: a.title_en || a.title_ko,
    description: a.desc_en || a.desc_ko,
    pages: a.pages,
    players: p,
    koreanOnly: !!a.korean_only,
    text: `${a.title_en} ${a.desc_en} ${CATEGORY[a.category]} ${FORMAT[a.format_ko] || ""}`.toLowerCase(),
  };
});

// Small synonym map so everyday requests land on the right words in the catalog.
const SYNONYMS = {
  kids: ["child", "children", "family", "kid", "colouring"],
  two: ["each other", "couple"],
  child: ["kids", "children", "family"],
  family: ["kids", "parent", "home"],
  team: ["colleague", "coworker", "work", "meeting", "icebreaker"],
  work: ["colleague", "team"],
  icebreaker: ["first", "meeting", "get to know"],
  calm: ["heart", "comfort", "rest", "slow", "breath"],
  anxious: ["heart", "comfort", "worry", "calm"],
  sad: ["heart", "comfort", "letter", "unsent"],
  bedtime: ["night", "evening", "end of the day", "calm"],
  morning: ["morning", "start of the day"],
  handwriting: ["copywork", "tracing", "trace", "letters"],
  writing: ["journal", "letter", "lines", "copywork"],
  couple: ["each other", "two", "partner"],
  friends: ["get to know", "each other", "group"],
  game: ["play", "game"],
  learn: ["world", "learning"],
};

function tokens(q) {
  return q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
}

const INTENT = {
  talk: ["talk", "conversation", "questions", "chat", "discuss"],
  play: ["play", "game", "games", "colouring", "coloring", "bingo", "craft"],
  self: ["journal", "alone", "myself", "reflect", "diary", "writing", "write"],
  trace: ["handwriting", "copywork", "tracing", "trace"],
  world: ["learn", "learning", "picture", "pictures", "toddler", "toddlers", "vocabulary"],
  discuss: ["debate", "discussion", "class", "classroom"],
};

const AUDIENCE = {
  family: { cue: ["kid", "kids", "child", "children", "family", "son", "daughter", "toddler", "parent"], fit: ["family", "child", "kid", "parent", "mom", "dad", "sibling", "colouring", "picture cards"], clash: ["colleague", "team", "couple", "taaruf"] },
  work: { cue: ["team", "work", "colleague", "colleagues", "office", "coworkers"], fit: ["colleague", "team", "new person", "first gathering"], clash: ["family", "couple", "child", "taaruf"] },
  couple: { cue: ["couple", "partner", "husband", "wife", "spouse", "marriage"], fit: ["couple", "each other", "taaruf", "us"], clash: ["colleague", "child"] },
};

function audience(a, words) {
  let s = 0;
  for (const k of Object.values(AUDIENCE)) {
    if (!words.some((w) => k.cue.includes(w))) continue;
    if (k.fit.some((f) => a.text.includes(f))) s += 5;
    if (k.clash.some((c) => a.text.includes(c))) s -= 6;
  }
  return s;
}

function score(a, words) {
  let s = audience(a, words);
  for (const w of words) if ((INTENT[a.category] || []).includes(w)) s += 4;
  for (const w of words) {
    if (a.title.toLowerCase().includes(w)) s += 3;
    if (a.text.includes(w)) s += 2;
    for (const syn of SYNONYMS[w] || []) if (a.text.includes(syn)) s += 1;
  }
  return s;
}

function fits(a, people) {
  if (!people) return true;
  return a.players.min <= people && (a.players.max === null || a.players.max >= people);
}

// 72 of the 217 activities exist only in Korean: their /en/, /ja/ ... URLs return 200 but
// render the generic list page (canonical -> /<lang>/contents). Never hand out those dead ends.
function link(a, language) {
  const lang = a.koreanOnly ? "ko" : language;
  return `https://zemina.wagzak.io/${lang}/contents/${a.category}/${a.slug}?utm_source=ai-assistant&utm_medium=mcp&utm_campaign=zemina-mcp`;
}

function view(a, language) {
  return {
    title: a.title,
    what_it_is: a.description,
    kind: a.kind,
    format: a.format,
    players: a.players.label,
    pages: a.pages ?? undefined,
    link: link(a, language),
    available_in: a.koreanOnly ? "Korean only (no translated page yet)" : "51 languages",
    note: a.koreanOnly && language !== "ko"
      ? "Free printable PDF. This one is only published in Korean so far; pictures-only sheets still work."
      : "Free printable PDF, no sign-up. Open the link to download or print.",
  };
}

const server = new McpServer({ name: "zemina", version: "0.1.0" });

server.tool(
  "find_activities",
  "Find free printable ZemiNa activities (question cards, journals, games, copywork, worksheets) that fit a situation. " +
    "Use it when someone wants something to do with kids, family, friends, a team or alone, offline and on paper.",
  {
    situation: z.string().describe("What the person wants, in their words, e.g. 'rainy afternoon with two kids' or 'icebreaker for a new team'"),
    people: z.number().int().min(1).max(30).optional().describe("How many people will take part"),
    kind: z.enum(["talk", "discuss", "play", "self", "trace", "world"]).optional().describe("Limit to one kind of activity"),
    language: z.string().default("en").describe("Language code for the links, e.g. en, hi, ja, es. 51 are available."),
    limit: z.number().int().min(1).max(10).default(5),
  },
  async ({ situation, people, kind, language, limit }) => {
    const lang = languages.includes(language) ? language : "en";
    const words = tokens(situation);
    const preferTranslated = (a) => (lang !== "ko" && a.koreanOnly ? -2 : 0);
    const ranked = activities
      .filter((a) => (!kind || a.category === kind) && fits(a, people))
      .map((a) => ({ a, s: score(a, words) + (score(a, words) > 0 ? preferTranslated(a) : 0) }))
      .sort((x, y) => y.s - x.s || (x.a.pages ?? 99) - (y.a.pages ?? 99));
    const top = ranked.filter((r) => r.s > 0).slice(0, limit);
    const picks = (top.length ? top : ranked.slice(0, limit)).map((r) => view(r.a, lang));
    const result = {
      matched_on: words,
      language: lang,
      language_fallback: lang !== language ? `'${language}' is not available, showing English` : undefined,
      results: picks,
    };
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

server.tool(
  "get_activity",
  "Get one ZemiNa activity by its slug, with its link in the requested language.",
  {
    slug: z.string().describe("Activity slug, e.g. 'family-questions'"),
    language: z.string().default("en"),
  },
  async ({ slug, language }) => {
    const a = activities.find((x) => x.slug === slug);
    if (!a) return { isError: true, content: [{ type: "text", text: `No activity called '${slug}'.` }] };
    const lang = languages.includes(language) ? language : "en";
    return { content: [{ type: "text", text: JSON.stringify(view(a, lang), null, 2) }] };
  }
);

server.tool(
  "list_languages",
  "List the 51 language codes ZemiNa activities are available in.",
  {},
  async () => ({ content: [{ type: "text", text: JSON.stringify(languages) }] })
);

await server.connect(new StdioServerTransport());
