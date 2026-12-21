// Builds data/positions.json for the PhD & opportunity finder.
// Runs on GitHub Actions (see .github/workflows/update-positions.yml), never in visitors' browsers.
// Sources: EURAXESS search result pages and the jobs.ac.uk RSS feeds. Be polite: one request at a time, a pause between requests.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UA = 'Mozilla/5.0 (compatible; bykaran-position-index/1.0; +https://bykaran.github.io/phd-finder.html)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/* ---------- text helpers ---------- */
export const decode = s => String(s ?? '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
export const stripTags = h => decode(String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/(p|div|li|tr|h\d|dd|dt|section|article|span)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '));
export const squash = s => decode(s).replace(/\s+/g, ' ').trim();
const lines = h => stripTags(h).split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

export function labelValue(lns, labels) {
  const re = new RegExp(`^(?:${labels.join('|')})\\s*[:：]?\\s*(.*)$`, 'i');
  for (let i = 0; i < lns.length; i++) {
    const m = lns[i].match(re);
    if (!m) continue;
    let v = m[1].trim();
    if (!v && lns[i + 1]) v = lns[i + 1];
    if (v) return v.slice(0, 200);
  }
  return '';
}

export function parseDate(str) {
  const s = String(str ?? '');
  let m = s.match(/\b(20\d{2})-(\d{2})-(\d{2})(?!\d)/);
  let y, mo, d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([A-Za-z]{3,9})\.?,?\s+(20\d{2})\b/))) [d, mo, y] = [+m[1], MONTHS[m[2].slice(0, 4).toLowerCase()] ?? MONTHS[m[2].slice(0, 3).toLowerCase()], +m[3]];
  else if ((m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/))) [mo, d, y] = [MONTHS[m[1].slice(0, 4).toLowerCase()] ?? MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2], +m[3]];
  else if ((m = s.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  if (!y || !mo || !d || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/* ---------- classification ---------- */
const TYPE_RULES = [
  ['Postdoc', /post-?\s?doc|post-?doctoral|postdoctoral/i],
  ['PhD', /\bph\.?\s?d\b|doctoral|doctorate|doctoral candidate|promovend|doktorand|early[- ]stage researcher|\bdc\d+\b|studentship/i],
  ['Fellowship', /fellowship|\bfellow\b/i],
  ['Scholarship', /scholarship|stipend|bursary|grant for students/i],
  ['Internship', /\bintern(ship)?s?\b|traineeship|\btrainee\b|work placement|summer student|working student|werkstudent/i],
  ["Master's / thesis", /master'?s?\s+(thesis|project|student)|msc\s+(thesis|project)|bachelor'?s?\s+thesis|thesis (project|position)/i],
  ['Faculty / Professor', /professor|lecturer|faculty|tenure|chair of|assistant prof|associate prof/i],
  ['Research job', /research (assistant|associate|engineer|scientist|officer|fellow|technician)|researcher|scientist|\bpost\b.*research|technician|lab manager|staff scientist/i],
  ['Industry job', /\bengineer\b|developer|analyst|consultant|manager|r&d/i],
];
export function classifyType(title, body = '') {
  for (const [t, re] of TYPE_RULES) if (re.test(title)) return t;
  for (const [t, re] of TYPE_RULES.slice(0, 6)) if (re.test(body.slice(0, 600))) return t;
  return 'Other';
}
const FIELD_RULES = [
  ['Materials & metallurgy', /material|metallurg|alloy|corrosion|polymer|ceramic|composite|nano|coating|additive manufactur|steel|crystal|microstructure/i],
  ['Engineering', /engineer|mechanic|civil|aerospace|robot|manufactur|structur|fluid|thermodynam|automotive|electrical|electronic|mechatronic|control/i],
  ['Physics', /physic|quantum|photon|optic|laser|astro|particle|plasma|condensed matter/i],
  ['Chemistry', /chemi|catalys|electrochem|molecul|synthesis|spectroscop/i],
  ['Computer science & AI', /computer|software|machine learning|artificial intelligence|\bai\b|data science|deep learning|algorithm|cyber|informatics|neural/i],
  ['Mathematics & statistics', /mathemat|statistic|stochastic|numerical|optimi[sz]ation|computational/i],
  ['Life sciences', /biolog|genetic|genom|ecolog|neuro|biochem|microb|molecular bio|cell|plant|zoolog|bioinformatic/i],
  ['Medicine & health', /medic|clinical|health|cancer|disease|pharma|patient|nursing|epidemiolog|immun|biomedical/i],
  ['Earth & environment', /climate|environment|geolog|geophys|ocean|atmospher|hydrolog|earth|sustainab|ecosystem|geograph/i],
  ['Energy', /energy|battery|batteries|hydrogen|solar|photovoltaic|fuel cell|wind|nuclear|fusion|grid/i],
  ['Social sciences & economics', /econom|social|politic|sociolog|psycholog|educat|law\b|management|business|finance|anthropolog/i],
  ['Humanities & arts', /histor|philosoph|literatur|linguist|language|art\b|music|theolog|archaeolog|cultur/i],
];
export function classifyFields(text) {
  const out = FIELD_RULES.filter(([, re]) => re.test(text)).map(([f]) => f);
  return out.length ? out.slice(0, 4) : ['Other'];
}
const COUNTRIES = ['United Kingdom', 'United States', 'Czech Republic', 'Czechia', 'North Macedonia', 'Bosnia and Herzegovina', 'Netherlands', 'Switzerland', 'Luxembourg', 'Liechtenstein', 'Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Iceland', 'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Malta', 'Norway', 'Poland', 'Portugal', 'Romania', 'Serbia', 'Slovakia', 'Slovenia', 'Spain', 'Sweden', 'Turkey', 'Ukraine', 'Canada', 'Australia', 'China', 'Japan', 'Singapore', 'India', 'Israel', 'Brazil', 'South Korea', 'New Zealand', 'United Arab Emirates', 'Saudi Arabia'];
export function findCountry(text) {
  const t = String(text);
  if (/\bUK\b/.test(t)) return 'United Kingdom';
  for (const c of COUNTRIES) if (new RegExp(`\\b${c}\\b`, 'i').test(t)) return c === 'Czechia' ? 'Czech Republic' : c;
  return '';
}
const FUNDED_RE = /fully[- ]funded|funded (phd|position|project)|salary|stipend|scholarship|bursary|remuneration|gross (monthly )?(salary|pay)|paid position|£\s?\d|€\s?\d|eur\s?\d|\d\s?(€|eur\b|£)/i;

/* ---------- EURAXESS ---------- */
export function parseEuraxessList(html) {
  const re = /<a\b[^>]*href=["'](?:https?:\/\/euraxess\.ec\.europa\.eu)?(?:\/[a-z]{2})?\/jobs\/(\d{4,})(?:[?#][^"']*)?["'][^>]*>([\s\S]*?)<\/a>/gi;
  const hits = []; let m;
  while ((m = re.exec(html))) hits.push({ id: m[1], index: m.index, text: squash(stripTags(m[2])) });
  const order = [...new Set(hits.map(h => h.id))];
  const items = [];
  for (const id of order) {
    const mine = hits.filter(h => h.id === id);
    const start = mine[0].index;
    const nextHit = hits.find(h => h.index > start && h.id !== id);
    const block = html.slice(start, nextHit ? nextHit.index : start + 5000);
    const title = mine.map(h => h.text).filter(t => t.length >= 8 && !/^(read more|apply|more|view|details|see more)/i.test(t)).sort((a, b) => b.length - a.length)[0];
    if (!title) continue;
    const lns = lines(block);
    const org = labelValue(lns, ['organisation\\s*/\\s*company', 'organi[sz]ation', 'company', 'employer', 'hosting\\s+organi[sz]ation']);
    const country = labelValue(lns, ['country', 'work\\s+location', 'location']);
    const deadline = parseDate(labelValue(lns, ['application\\s+deadline', 'deadline', 'closing\\s+date']));
    const posted = parseDate(labelValue(lns, ['posted\\s+on', 'posted', 'published', 'date\\s+posted']));
    const profile = labelValue(lns, ['research\\s+field', 'field', 'job\\s+profile', 'positions?', 'researcher\\s+profile']);
    const text = `${title} ${profile} ${lns.join(' ')}`;
    items.push({
      id: `euraxess-${id}`, source: 'EURAXESS', title: title.slice(0, 220), org: squash(org).slice(0, 140),
      country: findCountry(country) || findCountry(lns.join(' ')) || squash(country).slice(0, 60), city: '',
      url: `https://euraxess.ec.europa.eu/jobs/${id}`, deadline, posted,
      type: classifyType(title, `${profile} ${lns.join(' ')}`), fields: classifyFields(`${title} ${profile}`), funded: FUNDED_RE.test(text), summary: squash(profile).slice(0, 200),
    });
  }
  return items;
}

/* ---------- jobs.ac.uk (RSS) ---------- */
export function parseRss(xml, sourceName = 'jobs.ac.uk') {
  const items = [];
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const g = tag => { const r = m[1].match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i')); return r ? r[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : ''; };
    const link = decode(g('link')).trim();
    const title = squash(stripTags(g('title')));
    if (!/^https?:\/\//i.test(link) || !title) continue;
    const descLines = lines(g('description'));
    const desc = descLines.join(' ');
    const deadline = parseDate((desc.match(/clos(?:es|ing)(?: date)?:?\s*([^|;]{4,40})/i) ?? [])[1] ?? '');
    const pub = g('pubDate') ? new Date(g('pubDate')) : null;
    const loc = (desc.match(/location:?\s*([^|;]{2,60}?)(?=\s+(?:salary|closes|date|employer|$)|[|;])/i) ?? [])[1] ?? '';
    const org = (desc.match(/employer:?\s*([^|;]{2,100}?)(?=\s+(?:location|salary|closes|date)|[|;]|$)/i) ?? desc.match(/((?:University|Universit[äey]t?|Institute|College|ETH|Centre|Center|Laboratory)\b[^,.;|]{3,70})/) ?? [])[1] ?? '';
    const id = 'jobsacuk-' + (link.match(/\/job\/([A-Za-z0-9]+)/)?.[1] ?? Buffer.from(link).toString('base64url').slice(-14));
    items.push({
      id, source: sourceName, title: title.slice(0, 220), org: squash(org).slice(0, 140), country: findCountry(`${loc} ${desc}`) || 'United Kingdom', city: squash(loc).slice(0, 60),
      url: link, deadline, posted: pub && !isNaN(pub) ? pub.toISOString().slice(0, 10) : '',
      type: classifyType(title, desc), fields: classifyFields(`${title} ${desc}`), funded: FUNDED_RE.test(desc), summary: desc.slice(0, 220),
    });
  }
  return items;
}

/* ---------- network ---------- */
async function get(url, tries = 2) {
  for (let i = 0; i < tries; i++) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 25000);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml,application/rss+xml,*/*' }, signal: ctrl.signal, redirect: 'follow' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) { if (i === tries - 1) throw e; await sleep(2000); } finally { clearTimeout(t); }
  }
}

const EURAXESS_QUERIES = ['PhD', 'doctoral', 'postdoctoral', 'fellowship', 'scholarship', 'internship', 'research assistant', 'materials', 'engineering', 'physics', 'chemistry', 'computer science', 'machine learning', 'biology', 'medicine', 'energy', 'mathematics', 'economics', 'climate', 'professor'];
const EURAXESS_PAGES = 4;

async function crawlEuraxess(log) {
  const out = [];
  for (const q of EURAXESS_QUERIES) {
    for (let p = 0; p < EURAXESS_PAGES; p++) {
      try {
        const html = await get(`https://euraxess.ec.europa.eu/jobs/search?keywords=${encodeURIComponent(q)}&page=${p}`);
        const got = parseEuraxessList(html);
        out.push(...got);
        if (got.length < 5) break;
      } catch (e) { log.push(`EURAXESS "${q}" page ${p}: ${e.message}`); break; }
      await sleep(1200);
    }
  }
  return out;
}

async function crawlJobsAc(log) {
  const out = [];
  let feeds = [];
  try {
    const idx = await get('https://www.jobs.ac.uk/feeds');
    const sections = [...new Set([...idx.matchAll(/href=["']([^"']*\/feeds\/(?:subject-areas|locations|job-types)[^"']*)["']/gi)].map(m => new URL(decode(m[1]), 'https://www.jobs.ac.uk').toString()))].slice(0, 14);
    for (const s of sections) {
      try {
        const html = await get(s);
        for (const m of html.matchAll(/href=["']([^"']+)["']/gi)) {
          const u = decode(m[1]);
          if (/rss|\.xml|format=rss|\/feed/i.test(u) && !/\/feeds\/(subject-areas|locations|job-types)\/?$/i.test(u) && !/\/feeds\/(subject-areas|locations|job-types)\/[a-z0-9-]+\/?$/i.test(u)) feeds.push(new URL(u, 'https://www.jobs.ac.uk').toString());
        }
      } catch (e) { log.push(`jobs.ac.uk section ${s}: ${e.message}`); }
      await sleep(1000);
    }
  } catch (e) { log.push(`jobs.ac.uk feed index: ${e.message}`); }
  feeds = [...new Set(feeds)].slice(0, 60);
  log.push(`jobs.ac.uk feeds discovered: ${feeds.length}`);
  for (const f of feeds) {
    try { out.push(...parseRss(await get(f))); } catch (e) { log.push(`jobs.ac.uk ${f}: ${e.message}`); }
    await sleep(1000);
  }
  return out;
}

/* ---------- main ---------- */
const OUT = 'data/positions.json';
async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { items: [] };
  const prevById = new Map((prev.items ?? []).map(i => [i.id, i]));
  const log = [];
  const sources = [];
  const fresh = [];
  for (const [name, fn] of [['EURAXESS', crawlEuraxess], ['jobs.ac.uk', crawlJobsAc]]) {
    const before = log.length;
    let got = [];
    try { got = await fn(log); } catch (e) { log.push(`${name}: ${e.message}`); }
    const unique = [...new Map(got.map(i => [i.id, i])).values()];
    sources.push({ name, count: unique.length, ok: unique.length > 0, notes: log.slice(before).slice(0, 5) });
    fresh.push(...unique);
  }
  console.log(log.join('\n'));
  if (!fresh.length) { console.error('No positions fetched from any source; keeping the previous file.'); process.exit(1); }

  const merged = new Map();
  for (const i of fresh) merged.set(i.id, { ...i, first_seen: prevById.get(i.id)?.first_seen ?? today, last_seen: today });
  for (const [id, old] of prevById) { // keep recently seen items that this run's queries did not return
    if (merged.has(id)) continue;
    const age = (Date.parse(today) - Date.parse(old.last_seen ?? today)) / 86400000;
    if (age <= 10) merged.set(id, old);
  }
  const items = [...merged.values()]
    .filter(i => /^https?:\/\//i.test(i.url) && (!i.deadline || i.deadline >= today))
    .filter(i => i.deadline || (Date.parse(today) - Date.parse(i.posted || i.first_seen)) / 86400000 <= 120)
    .sort((a, b) => (b.posted || b.first_seen).localeCompare(a.posted || a.first_seen));
  mkdirSync('data', { recursive: true });
  writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), sources, items }) + '\n');
  console.log(`Wrote ${items.length} positions`, sources.map(s => `${s.name}:${s.count}`).join(' '));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
