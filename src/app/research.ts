// Live search on PubMed (the US National Library of Medicine), so answers can use studies newer than the built-in list.
// Only a short topic goes out. Anything that looks personal is stripped first.
export interface Paper {
  pmid: string;
  title: string;
  source: string;
  year: string;
  type: string;
  abstract: string;
}

const BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';

/** Keep topic words only: no numbers, names, sentences about a person, or odd characters. */
export function cleanQuery(q: string): string {
  return q
    .replace(/[^\p{L}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !/^(i|im|my|me|mine|am|he|she|his|her|you|your|the|and|or|of|for|in|with|year|years|old|kg|cm)$/i.test(w))
    .slice(0, 8)
    .join(' ')
    .slice(0, 90);
}

const txt = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

export function parsePubmed(xml: string): Paper[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  return [...doc.querySelectorAll('PubmedArticle')].map((a) => {
    const types = [...a.querySelectorAll('PublicationType')].map(txt);
    return {
      pmid: txt(a.querySelector('PMID')),
      title: txt(a.querySelector('ArticleTitle')).replace(/\.$/, ''),
      source: txt(a.querySelector('Journal > ISOAbbreviation')) || txt(a.querySelector('Journal > Title')),
      year: txt(a.querySelector('JournalIssue PubDate > Year')) || txt(a.querySelector('PubDate > MedlineDate')).slice(0, 4) || txt(a.querySelector('ArticleDate > Year')),
      type: types.find((t) => /meta-analysis/i.test(t)) ?? types.find((t) => /systematic review/i.test(t)) ?? types.find((t) => /randomized/i.test(t)) ?? types.find((t) => /review/i.test(t)) ?? 'Study',
      abstract: [...a.querySelectorAll('Abstract > AbstractText')].map(txt).join(' '),
    };
  }).filter((p) => p.pmid && p.title && p.abstract);
}

async function ids(term: string, n: number): Promise<string[]> {
  const r = await fetch(`${BASE}esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=${n}&term=${encodeURIComponent(term)}`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('PubMed is not answering.');
  return ((await r.json()) as { esearchresult?: { idlist?: string[] } }).esearchresult?.idlist ?? [];
}

const RANK = [/meta-analysis/i, /systematic review/i, /randomized/i, /review/i];
const rank = (p: Paper) => {
  const i = RANK.findIndex((r) => r.test(p.type));
  return i < 0 ? RANK.length : i;
};

/** Best recent evidence first: pooled reviews, then trials, then anything recent if the topic is thinly studied. */
export async function searchPubmed(query: string, n = 4): Promise<Paper[]> {
  const q = cleanQuery(query);
  if (!q) return [];
  const since = new Date().getFullYear() - 6;
  // leaves out animal studies without requiring the "humans" tag, which brand-new papers do not have yet
  const recent = `AND ("${since}"[dp] : "3000"[dp]) NOT (animals[mh] NOT humans[mh])`;
  let found: string[] = [];
  for (const type of ['AND (meta-analysis[pt] OR systematic review[pt])', 'AND (randomized controlled trial[pt] OR review[pt])', '']) {
    found = [...new Set([...found, ...(await ids(`(${q}) ${type} ${recent}`, n))])].slice(0, n);
    if (found.length >= 2) break;
  }
  if (!found.length) return [];
  const r = await fetch(`${BASE}efetch.fcgi?db=pubmed&retmode=xml&id=${found.join(',')}`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('PubMed is not answering.');
  return parsePubmed(await r.text()).sort((a, b) => rank(a) - rank(b) || Number(b.year) - Number(a.year));
}
