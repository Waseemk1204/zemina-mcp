// Runs the server over stdio the way Claude Desktop would, and prints real answers.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "zemina-test", version: "0.1.0" });
await client.connect(new StdioClientTransport({ command: "node", args: ["server.js"] }));

const { tools } = await client.listTools();
console.log("TOOLS:", tools.map((t) => t.name).join(", "));

const asks = [
  { situation: "rainy afternoon with my two kids, something to talk about", people: 3, language: "en", limit: 3 },
  { situation: "icebreaker for a new team at work", people: 6, language: "hi", limit: 3 },
  { situation: "calm writing before bed, alone", people: 1, language: "ja", limit: 3 },
];
for (const a of asks) {
  const r = await client.callTool({ name: "find_activities", arguments: a });
  const out = JSON.parse(r.content[0].text);
  console.log(`\nASK: "${a.situation}" (people=${a.people}, lang=${a.language})`);
  for (const x of out.results) console.log(`  - ${x.title} [${x.kind}, ${x.players}${x.pages ? ", " + x.pages + "p" : ""}] ${x.link}`);
}
const one = await client.callTool({ name: "get_activity", arguments: { slug: "family-questions", language: "es" } });
console.log("\nGET family-questions (es):", JSON.parse(one.content[0].text).link);
await client.close();
