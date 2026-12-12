// "Ask the book" guide: answers readers' questions using only passages from the book.
// Runs as a Supabase Edge Function so the Claude API key stays on the server.
// Secrets: ANTHROPIC_API_KEY (set by the author). SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const FREE = new Set(["front", "intro", "ch1"]);
const DAILY = { member: 30, reader: 8 }; // questions per person per day (cost control)
const MODEL = "claude-opus-5-5";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

// ---------- the book, loaded once per warm instance from the private bucket ----------
type Para = { id: string; part: string; sec: string; secTitle: string; am: string; en: string; ar: string; tf: Map<string, number>; len: number; head: Set<string> };
type Book = { paras: Para[]; idf: Map<string, number>; avg: number; partTitle: Map<string, [string, string]>; secTitle: Map<string, { am: string; en: string; ar: string; part: string }> };
let BOOK: Promise<Book> | null = null;
const MARK = /<span class="verify">[^<]*<\/span>|\s*\[(?:ይረጋገጥ|to verify|يُتحقق منه)[^\]]*\]/gi;
const DROP = new Set(["ch7.s38.p4", "ch7.closing.p6", "ch8.x82.p3", "ch9.further-reading.p3", "ch9.further-reading.p4", "ch9.further-reading.p5"]);
const plain = (h: string) => (h || "").replace(MARK, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const STOP = new Set("the a an and or of to in on for is are was were be by with as at it this that these those what which who whom how why when where does do did can could should would about from into your you my me our we they their his her its not ምን ምንድን ነው ናቸው እና ወይም ላይ ውስጥ ይህ ያ እንዴት ለምን መቼ የት ማን ስለ ወደ ነበር አለ አሉ ما ماذا هو هي في من على عن كيف لماذا متى أين هل إلى أو".split(" "));
function tokens(s: string): string[] {
  const out: string[] = [];
  for (const w of s.toLowerCase().replace(/[ً-ْ]/g, "").split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.push(w);
    if (/[ሀ-፿]/.test(w)) { // Amharic: drop a leading የ/በ/ለ/ከ/እንደ, and also match on the word's start
      const b = w.replace(/^(?:እንደ|የ|በ|ለ|ከ)(?=..)/u, ""); if (b !== w) out.push(b);
      if (b.length > 3) out.push("~" + b.slice(0, 3)); }
    if (/^[a-z]+$/.test(w) && w.length > 5) out.push("~" + w.slice(0, 5));
    if (/[؀-ۿ]/.test(w) && w.length > 4) out.push("~" + w.replace(/^ال/, "").slice(0, 4));
  }
  return out;
}
async function loadBook(admin: ReturnType<typeof createClient>): Promise<Book> {
  const get = async (f: string) => { const { data, error } = await admin.storage.from("book").download("data/" + f); if (error || !data) throw new Error("book file missing: " + f); return JSON.parse(await data.text()); };
  const [am, en, ar] = await Promise.all([get("book.json"), get("book-en.json"), get("book-ar.json")]);
  const paras: Para[] = []; const partTitle = new Map<string, [string, string]>(); const secTitle = new Map<string, { am: string; en: string; ar: string; part: string }>();
  for (const p of am.parts) {
    partTitle.set(p.id, [p.title_am, p.title_en]);
    for (const s of p.sections) {
      if (s.id.endsWith(".verification") || s.refs) continue;
      secTitle.set(s.id, { am: s.title, en: en.sections?.[s.id] || s.title, ar: ar.sections?.[s.id] || s.title, part: p.id });
      for (const b of s.blocks) {
        if (DROP.has(b.id)) continue;
        const a = plain(b.html); if (a.length < 25) continue;
        const e = plain(en.blocks?.[b.id] || ""), r = plain(ar.blocks?.[b.id] || "");
        const tf = new Map<string, number>(); const tk = tokens(`${a} ${e} ${r}`); for (const t of tk) tf.set(t, (tf.get(t) || 0) + 1);
        paras.push({ id: b.id, part: p.id, sec: s.id, secTitle: s.title, am: a, en: e, ar: r, tf, len: tk.length, head: new Set(tokens(`${p.title_am} ${p.title_en} ${s.title} ${en.sections?.[s.id] || ""} ${ar.sections?.[s.id] || ""}`)) });
      }
    }
  }
  const df = new Map<string, number>(); for (const p of paras) for (const t of new Set([...p.tf.keys(), ...p.head])) df.set(t, (df.get(t) || 0) + 1);
  const idf = new Map<string, number>(); for (const [t, n] of df) idf.set(t, Math.log(1 + (paras.length - n + .5) / (n + .5)));
  const avg = paras.reduce((a, p) => a + p.len, 0) / paras.length;
  return { paras, idf, avg, partTitle, secTitle };
}
function search(book: Book, q: string, allow: (part: string) => boolean, k: number) {
  const qt = [...new Set(tokens(q))];
  // BM25 over the paragraph text in all three languages, plus a boost when the section or chapter title matches
  return book.paras.filter(p => allow(p.part)).map(p => { let s = 0
      for (const t of qt) { const w = (book.idf.get(t) || 0) * (t.startsWith("~") ? .5 : 1); const f = p.tf.get(t) || 0
        if (f) s += w * (f * 2.2) / (f + 1.2 * (.25 + .75 * p.len / book.avg)); if (p.head.has(t)) s += w * 1.2 }
      return { p, s }; })
    .filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map(x => x.p);
}

const LANG = { am: "Amharic", en: "English", ar: "Arabic" } as const;
const SYSTEM = `You are the reading guide for the book "AI & The Ethiopian Mind" (የኢትዮጵያ አእምሮ እና አርቲፊሻል ኢንተለጀንስ) by Tibebu Taye Gulilat. In the app you are called "Ask Tibebu". You are an AI guide to the book, not the author himself: if a reader asks who you are, say so plainly. Readers ask you questions by voice or text, and your answer is read aloud.

How to answer:
- Use only the book passages provided in the message. Do not add facts, names, dates, numbers or quotations that are not in them. If the passages do not answer the question, say so plainly and suggest which chapter or section to read, or how to rephrase.
- Keep the author's meaning. When you quote, quote exactly; otherwise explain in your own words and say it is the book's view ("the book argues…").
- Answer in the reader's language (given below), in warm, clear spoken sentences: no markdown, no bullet points, no headings. Usually 60 to 170 words. If the reader asks for practical guidance, give two or three concrete steps drawn from the book.
- After the answer, on its own last line, write SOURCES: followed by the section ids (like ch2.s5) of the passages you actually used, separated by commas. Write SOURCES: none if you used none.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "not_configured" }, 503);
    const auth = req.headers.get("Authorization") || "";
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: "sign_in" }, 401);
    const admin = createClient(url, service);
    const email = (u.user.email || "").toLowerCase();
    const { data: m } = await admin.from("members").select("email,active").ilike("email", email);
    const member = !!m?.some((r: any) => String(r.email).toLowerCase() === email && r.active);

    const body = await req.json().catch(() => ({}));
    const question = String(body.question || "").trim().slice(0, 600);
    const lang = (["am", "en", "ar"].includes(body.lang) ? body.lang : "am") as keyof typeof LANG;
    const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .filter((h: any) => (h?.role === "user" || h?.role === "assistant") && typeof h?.text === "string")
      .map((h: any) => ({ role: h.role, content: String(h.text).slice(0, 1500) }));
    if (question.length < 2) return json({ error: "empty" }, 400);

    // daily limit
    const since = new Date(); since.setUTCHours(0, 0, 0, 0);
    const { count } = await admin.from("ask_log").select("id", { count: "exact", head: true }).eq("user_id", u.user.id).gte("created_at", since.toISOString());
    const limit = member ? DAILY.member : DAILY.reader;
    if ((count || 0) >= limit) return json({ error: "limit", limit }, 429);

    BOOK ??= loadBook(admin).catch(e => { BOOK = null; throw e; });
    const book = await BOOK;
    const prevQ = history.filter((h: any) => h.role === "user").slice(-1).map((h: any) => h.content).join(" ");
    const hits = search(book, question + " " + question + " " + prevQ, p => member || FREE.has(p), 14);
    const lockedHits = member ? [] : search(book, question, p => !FREE.has(p), 6);
    const field = lang === "am" ? "am" : lang;
    let budget = 26000; const passages: string[] = [];
    for (const p of hits) {
      const txt = (field !== "am" && p[field]) ? `${p[field]}\n(Amharic original: ${p.am})` : p.am;
      if (budget - txt.length < 0 && passages.length >= 4) break;
      budget -= txt.length;
      const st = book.secTitle.get(p.sec); const pt = book.partTitle.get(p.part);
      passages.push(`<passage section="${p.sec}" chapter="${pt?.[1] || p.part}" title="${st?.en || st?.am || ""}">\n${txt}\n</passage>`);
    }
    const lockedNote = lockedHits.length
      ? `\nThe reader is not a member, so only the free parts (front matter, introduction, chapter 1) were searched. These members-only sections also look relevant; you may mention them by title and say they are in the full book, but do not describe their content:\n${[...new Set(lockedHits.map(p => p.sec))].map(s => { const t = book.secTitle.get(s)!; return `- ${book.partTitle.get(t.part)?.[1]}: ${t.en}`; }).join("\n")}`
      : "";
    const chapters = [...book.partTitle].map(([id, [a, e]]) => `${id}: ${e} / ${a}`).join("\n");
    const userMsg = `Reader's language: ${LANG[lang]}.\n\nChapters of the book:\n${chapters}\n\nBook passages found for this question:\n${passages.join("\n\n") || "(none found)"}\n${lockedNote}\n\nReader's question: ${question}`;

    const client = new Anthropic();
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [...history, { role: "user", content: userMsg }],
    } as any);
    await admin.from("ask_log").insert({ user_id: u.user.id, member });
    if (res.stop_reason === "refusal") return json({ answer: "", refused: true });
    let text = res.content.map((b: any) => b.type === "text" ? b.text : "").join("").trim();
    let ids: string[] = [];
    const m2 = text.match(/\n?SOURCES:\s*(.*)\s*$/i);
    if (m2) { text = text.slice(0, m2.index).trim(); ids = m2[1].split(/[,\s]+/).map(s => s.trim()).filter(s => book.secTitle.has(s)); }
    const sources = [...new Set(ids)].slice(0, 6).map(id => { const t = book.secTitle.get(id)!; return { id, part: t.part, title: t[lang] || t.am }; });
    return json({ answer: text, sources, member, left: limit - (count || 0) - 1 });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: "busy" }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: "not_configured" }, 503);
    if (e instanceof Anthropic.APIError) return json({ error: "ai_error", status: e.status }, 502);
    return json({ error: "server", detail: String((e as Error)?.message || e).slice(0, 200) }, 500);
  }
});
