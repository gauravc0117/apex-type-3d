import grammarPacksData from './grammarPacks.json';
import type { GrammarCategoryId, GrammarPack } from '../types/game';

export const GRAMMAR_PACKS: GrammarPack[] = grammarPacksData as GrammarPack[];
export const DEFAULT_GRAMMAR_CATEGORY: GrammarCategoryId = 'race';

export const WORD_POOL: string[] = GRAMMAR_PACKS[0].words;

export function getGrammarPackById(id?: string): GrammarPack {
  return (
    GRAMMAR_PACKS.find((pack) => pack.id === id) ||
    GRAMMAR_PACKS[0]
  );
}

export function getRandomWordList(
  count: number = 60,
  categoryId: GrammarCategoryId | string = DEFAULT_GRAMMAR_CATEGORY,
): string[] {
  const pack = getGrammarPackById(categoryId);
  const pool = pack.words;
  const result: string[] = [];
  let prev = '';

  for (let i = 0; i < count; i++) {
    let pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick === prev && pool.length > 1) {
      pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    }
    result.push(pick);
    prev = pick;
  }

  return result;
}
