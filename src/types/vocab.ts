export interface MeaningGroup {
  pos: string; // e.g., "v.", "n.", "adj."
  definitions: string[]; // All distinct meanings under this POS
}

export interface DerivativeItem {
  word: string;
  pos?: string;
  meaning: string;
}

export interface SynonymItem {
  word: string;
  meaning: string;
}

export interface PhraseItem {
  phrase: string;
  meaning: string;
}

export interface VocabWord {
  id: string;
  unitId: string;
  word: string;
  phonetic: string;
  meanings: MeaningGroup[];
  derivatives: DerivativeItem[];
  synonyms: SynonymItem[];
  phrases: PhraseItem[];
  confusables?: string[]; // Shape-similar or meaning-similar words for Stage 2 distractors
}

export interface VocabUnit {
  id: string;
  name: string; // e.g., "必考词 Unit 1"
  title: string; // e.g., "2027 考研英语红宝书 · 必考词Unit1"
  category?: string; // e.g., "必考词" | "基础词" | "超纲词"
  description?: string;
  words: VocabWord[];
}

export interface WordProgress {
  wordId: string;
  stage1Passed: boolean;
  attempts: number;
  errorCount: number;
  lastErrorRate: number; // 0 to 1
  lastReviewedAt: number | null;
  ebbinghausStage: number; // 0..6
  nextReviewAt: number | null;
}

export interface UnitProgress {
  unitId: string;
  stage1PassedWordIds: string[];
  stage2Completed: boolean;
  ebbinghausStage: number; // 0 = not passed yet, 1..6 = review stages
  lastPassedAt: number | null;
  nextReviewAt: number | null;
  reviewCount: number;
}

export interface LlmConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AppSettings {
  autoPlayAudio: boolean;
  accent: 'en-US' | 'en-GB';
  debugDayOffset: number; // Allows user to simulate +N days to test Ebbinghaus scheduling
  showStudyCardFirst: boolean; // Preview memory card on first encounter before blind recall
  includeDerivatives: boolean;
  includeSynonyms: boolean;
  includePhrases: boolean;
  llm: LlmConfig;
}

export interface ItemGradeResult {
  key: string;
  label: string;
  userInput: string;
  expected: string;
  isCorrect: boolean;
  feedback?: string;
  missingParts?: string[];
}

export interface WordGradeResult {
  wordId: string;
  allCorrect: boolean;
  correctCount: number;
  totalCount: number;
  errorRate: number; // 0..1
  usedLlm: boolean;
  meaningResults: ItemGradeResult[];
  derivativeResults: ItemGradeResult[];
  synonymResults: ItemGradeResult[];
  phraseResults: ItemGradeResult[];
}

export interface Stage1Answers {
  meanings: Record<string, string>; // key: pos index
  derivatives: Record<string, string>; // key: derivative index
  synonyms: Record<string, string>; // key: synonym index
  phrases: Record<string, string>; // key: phrase index
}
