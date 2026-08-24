import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { IMPORTED_WORLD_BOOK } from '../src/content/generated/worldbook.ts';
import { SAN14_REFERENCE } from '../src/content/san14Data.ts';
import { loadSan14OfficerData } from '../src/content/san14Officers.ts';

type CorpusDocument = {
  document_id: string;
  source: 'worldbook' | 'san14';
  title: string;
  content: string;
  content_version: string;
  visibility: 'player' | 'public';
};

function version(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
}

const worldbookDocuments: CorpusDocument[] = IMPORTED_WORLD_BOOK.entries
  .filter((entry) => entry.enabled && entry.injectionTarget !== 'writeback')
  .map((entry) => {
    const content = `${entry.name}\n${entry.content}`;
    return {
      document_id: entry.id,
      source: 'worldbook',
      title: entry.name,
      content,
      content_version: version(content),
      visibility: 'player',
    };
  });

const san14Groups = [
  ['formations', SAN14_REFERENCE.formations],
  ['terrain', SAN14_REFERENCE.terrain],
  ['tactics', SAN14_REFERENCE.tactics],
  ['policies', SAN14_REFERENCE.policies],
] as const;
const san14Documents = san14Groups.flatMap(([kind, rows]) => rows.map((row, index) => {
  const content = `${kind}\n${JSON.stringify(row)}`;
  return {
    document_id: `san14.${kind}.${index}`,
    source: 'san14' as const,
    title: `${kind}: ${String(row.name ?? index)}`,
    content,
    content_version: version(content),
    visibility: 'public' as const,
  };
}));

// Officers are exported as one document each: a player asks about a named
// person far more often than an abstract reference row, so this preserves the
// useful entity boundary instead of burying a roster in one giant chunk.
const officerData = await loadSan14OfficerData();
const officerDocuments: CorpusDocument[] = officerData.officers.map((officer) => {
  const content = [
    `武将：${officer.name}`,
    `五维：统率 ${officer.stats.leadership ?? '未知'}，武力 ${officer.stats.strength ?? '未知'}，智力 ${officer.stats.intelligence ?? '未知'}，政治 ${officer.stats.politics ?? '未知'}，魅力 ${officer.stats.charisma ?? '未知'}`,
    `主义：${officer.doctrine ?? '未知'}`,
    `个性：${officer.traits.join('、') || '无'}`,
    `战法：${officer.tactics.join('、') || '无'}`,
    `阵形：${officer.formations.join('、') || '无'}`,
    `政策：${officer.policies.join('、') || '无'}`,
  ].join('\n');
  return {
    document_id: `san14.officer.${officer.id}`,
    source: 'san14',
    title: `officer: ${officer.name}`,
    content,
    content_version: version(content),
    visibility: 'public',
  };
});

const target = resolve(process.cwd(), 'services/ai-gateway/data/bootstrap-corpus.json');
const corpus = {
  generatedAt: new Date().toISOString(),
  sourceManifest: SAN14_REFERENCE.manifest.sourceSha256,
  documents: [...worldbookDocuments, ...san14Documents, ...officerDocuments],
};
await mkdir(dirname(target), { recursive: true });
await writeFile(target, JSON.stringify(corpus, null, 2), 'utf8');
console.log(`Exported ${corpus.documents.length} derived RAG documents (${officerDocuments.length} officers) to ${target}`);
