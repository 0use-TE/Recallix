import { VocabUnit, VocabWord } from '../types/vocab';

export interface Stage2Question {
  word: VocabWord;
  promptPos: string;
  promptMeaning: string; // Partial meaning (intentionally incomplete)
  options: string[]; // 4 word choices (1 correct + 3 shape/meaning distractors)
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates Stage 2 quiz questions for a unit:
 * - Shows PARTIAL meaning (1 POS + 1 definition if multiple exist)
 * - Distractors prioritize confusables -> synonyms -> spelling-similar words (fast pre-filtered)
 */
export function buildStage2Questions(unit: VocabUnit, allUnits: VocabUnit[]): Stage2Question[] {
  // Index all unique words by first letter for fast O(1) shape-similar lookup across 6500+ words
  const byFirstChar = new Map<string, string[]>();
  const allWordStrings: string[] = [];
  const seen = new Set<string>();

  for (const u of allUnits) {
    for (const w of u.words) {
      const lw = w.word.toLowerCase();
      if (!lw || seen.has(lw)) continue;
      seen.add(lw);
      allWordStrings.push(w.word);
      const ch = lw[0];
      const bucket = byFirstChar.get(ch);
      if (bucket) bucket.push(w.word);
      else byFirstChar.set(ch, [w.word]);
    }
  }

  const questions: Stage2Question[] = unit.words.map((target) => {
    const randomMeaningGroup =
      target.meanings[Math.floor(Math.random() * target.meanings.length)] || {
        pos: '释义',
        definitions: ['暂无释义'],
      };

    let selectedDefs = randomMeaningGroup.definitions;
    if (selectedDefs.length > 1) {
      const pickIdx = Math.floor(Math.random() * selectedDefs.length);
      selectedDefs = [selectedDefs[pickIdx]];
    }

    const distractorSet = new Set<string>();
    const lowerTarget = target.word.toLowerCase();

    // Priority 1: Explicit confusables
    if (target.confusables && target.confusables.length > 0) {
      for (const c of shuffle(target.confusables)) {
        if (c.toLowerCase() !== lowerTarget && distractorSet.size < 2) {
          distractorSet.add(c);
        }
      }
    }

    // Priority 2: Synonyms (语义相近词)
    if (target.synonyms && target.synonyms.length > 0 && distractorSet.size < 3) {
      for (const s of shuffle(target.synonyms)) {
        if (
          s.word.toLowerCase() !== lowerTarget &&
          !distractorSet.has(s.word) &&
          distractorSet.size < 2
        ) {
          distractorSet.add(s.word);
        }
      }
    }

    // Priority 3: Spelling-similar words (形近词) from same starting letter + close length
    if (distractorSet.size < 3) {
      const sameStart = byFirstChar.get(lowerTarget[0]) || allWordStrings;
      const candidates = sameStart.filter(
        (w) =>
          w.toLowerCase() !== lowerTarget &&
          !distractorSet.has(w) &&
          Math.abs(w.length - target.word.length) <= 2
      );
      const pool = candidates.length >= 10 ? candidates : sameStart;
      const scored = pool
        .filter((w) => w.toLowerCase() !== lowerTarget && !distractorSet.has(w))
        .map((w) => ({
          word: w,
          dist: levenshtein(lowerTarget, w.toLowerCase()),
        }))
        .sort((a, b) => a.dist - b.dist);

      for (const item of scored) {
        if (distractorSet.size < 3) {
          distractorSet.add(item.word);
        } else {
          break;
        }
      }
    }

    const fallbackPool = ['abundant', 'achieve', 'adopt', 'approve', 'assess', 'attribute'];
    for (const fb of fallbackPool) {
      if (distractorSet.size < 3 && fb !== lowerTarget) {
        distractorSet.add(fb);
      }
    }

    const options = shuffle([target.word, ...Array.from(distractorSet).slice(0, 3)]);

    return {
      word: target,
      promptPos: randomMeaningGroup.pos,
      promptMeaning: selectedDefs.join('；'),
      options,
    };
  });

  return shuffle(questions);
}
