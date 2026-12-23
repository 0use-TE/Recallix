import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Block,
  BlockTitle,
  Button,
  List,
  ListInput,
  ListItem,
  Navbar,
  NavbarBackLink,
  Preloader,
  Progressbar,
} from 'konsta/react';
import { Check, CheckCircle2, Volume2, XCircle } from 'lucide-react';
import {
  AppSettings,
  ItemGradeResult,
  Stage1Answers,
  VocabUnit,
  VocabWord,
  WordGradeResult,
} from '../types/vocab';
import { speakWord } from '../utils/audio';
import { gradeWord } from '../utils/grader';
import { computeRequeueOffset } from '../utils/ebbinghaus';

interface Stage1StudyProps {
  unit: VocabUnit;
  initialPassedWordIds: string[];
  settings: AppSettings;
  onWordResult: (wordId: string, passed: boolean, errorRate: number) => void;
  onStage1Complete: () => void;
  onExit: () => void;
}

const EMPTY_ANSWERS: Stage1Answers = {
  meanings: {},
  derivatives: {},
  synonyms: {},
  phrases: {},
};

function recomputeGradeSummary(res: WordGradeResult): WordGradeResult {
  const allItems = [
    ...res.meaningResults,
    ...res.derivativeResults,
    ...res.synonymResults,
    ...res.phraseResults,
  ];
  const totalCount = allItems.length;
  const correctCount = allItems.filter((i) => i.isCorrect).length;
  const errorRate = totalCount > 0 ? (totalCount - correctCount) / totalCount : 0;
  return {
    ...res,
    allCorrect: correctCount === totalCount,
    correctCount,
    totalCount,
    errorRate,
  };
}

export const Stage1Study: React.FC<Stage1StudyProps> = ({
  unit,
  initialPassedWordIds,
  settings,
  onWordResult,
  onStage1Complete,
  onExit,
}) => {
  const [queue, setQueue] = useState<VocabWord[]>(() => {
    const unpassed = unit.words.filter((w) => !initialPassedWordIds.includes(w.id));
    return unpassed.length > 0 ? unpassed : [...unit.words];
  });

  const [passedIds, setPassedIds] = useState<string[]>(() => {
    const unpassed = unit.words.filter((w) => !initialPassedWordIds.includes(w.id));
    return unpassed.length > 0 ? [...initialPassedWordIds] : [];
  });

  // Tracks already-mastered item keys per word so retries ONLY push missed items
  const [passedItemsByWord, setPassedItemsByWord] = useState<Record<string, string[]>>({});
  // Tracks which words have been previewed via Study Card in this session
  const [previewedWordIds, setPreviewedWordIds] = useState<string[]>([]);

  const [answers, setAnswers] = useState<Stage1Answers>(EMPTY_ANSWERS);
  const [gradeResult, setGradeResult] = useState<WordGradeResult | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [plannedOffset, setPlannedOffset] = useState<number>(0);
  const [attemptCounter, setAttemptCounter] = useState(0);

  const formRef = useRef<HTMLFormElement | null>(null);

  const currentWord = queue[0] || null;
  const totalWords = unit.words.length;
  const passedCount = passedIds.length;
  const progressRatio = totalWords > 0 ? Math.min(1, passedCount / totalWords) : 0;

  const alreadyPassedSet = useMemo(() => {
    if (!currentWord) return new Set<string>();
    return new Set(passedItemsByWord[currentWord.id] || []);
  }, [currentWord, passedItemsByWord]);

  // Combine mastered keys + user-disabled sections so disabled items are skipped in both UI & grading
  const effectiveSkipSet = useMemo(() => {
    const set = new Set<string>(alreadyPassedSet);
    if (!currentWord) return set;
    if (!settings.includeDerivatives) {
      currentWord.derivatives.forEach((_, idx) => set.add(`d-${idx}`));
    }
    if (!settings.includeSynonyms) {
      currentWord.synonyms.forEach((_, idx) => set.add(`s-${idx}`));
    }
    if (!settings.includePhrases) {
      currentWord.phrases.forEach((_, idx) => set.add(`p-${idx}`));
    }
    return set;
  }, [
    alreadyPassedSet,
    currentWord,
    settings.includeDerivatives,
    settings.includeSynonyms,
    settings.includePhrases,
  ]);

  const activeMeanings = useMemo(
    () =>
      currentWord
        ? currentWord.meanings
            .map((m, idx) => ({ m, idx, key: `m-${idx}` }))
            .filter(({ key }) => !effectiveSkipSet.has(key))
        : [],
    [currentWord, effectiveSkipSet]
  );

  const activeDerivatives = useMemo(
    () =>
      currentWord && settings.includeDerivatives
        ? currentWord.derivatives
            .map((d, idx) => ({ d, idx, key: `d-${idx}` }))
            .filter(({ key }) => !effectiveSkipSet.has(key))
        : [],
    [currentWord, settings.includeDerivatives, effectiveSkipSet]
  );

  const activeSynonyms = useMemo(
    () =>
      currentWord && settings.includeSynonyms
        ? currentWord.synonyms
            .map((s, idx) => ({ s, idx, key: `s-${idx}` }))
            .filter(({ key }) => !effectiveSkipSet.has(key))
        : [],
    [currentWord, settings.includeSynonyms, effectiveSkipSet]
  );

  const activePhrases = useMemo(
    () =>
      currentWord && settings.includePhrases
        ? currentWord.phrases
            .map((p, idx) => ({ p, idx, key: `p-${idx}` }))
            .filter(({ key }) => !effectiveSkipSet.has(key))
        : [],
    [currentWord, settings.includePhrases, effectiveSkipSet]
  );

  const activeTotalCount =
    activeMeanings.length +
    activeDerivatives.length +
    activeSynonyms.length +
    activePhrases.length;

  const isPreviewMode = Boolean(
    currentWord &&
      settings.showStudyCardFirst &&
      alreadyPassedSet.size === 0 &&
      !previewedWordIds.includes(currentWord.id)
  );

  useEffect(() => {
    if (currentWord && settings.autoPlayAudio) {
      speakWord(currentWord.word, settings.accent);
    }
    setAnswers(EMPTY_ANSWERS);
    setGradeResult(null);
    setPlannedOffset(0);
  }, [currentWord?.id, attemptCounter, settings.autoPlayAudio, settings.accent]);

  const resultLookup = useMemo(() => {
    if (!gradeResult) return new Map<string, ItemGradeResult>();
    const map = new Map<string, ItemGradeResult>();
    [
      ...gradeResult.meaningResults,
      ...gradeResult.derivativeResults,
      ...gradeResult.synonymResults,
      ...gradeResult.phraseResults,
    ].forEach((r) => map.set(r.key, r));
    return map;
  }, [gradeResult]);

  if (!currentWord) {
    return (
      <>
        <Navbar
          title={unit.name}
          left={<NavbarBackLink text="返回" onClick={onExit} />}
        />
        <div className="k-content-wrap">
          <Block strong inset className="mt-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-green-500" />
            <h2 className="mt-3 text-xl font-bold">阶段一已过关</h2>
            <p className="mt-1 text-sm opacity-60">
              {unit.name} 全部 {totalWords} 词释义默写通过，接下来进入阶段二看义选词测试。
            </p>
            <div className="mt-6 space-y-2.5">
              <Button
                large
                rounded
                colors={{ fillBgIos: 'bg-green-500' }}
                onClick={onStage1Complete}
              >
                开始阶段二测试
              </Button>
              <Button large rounded tonal onClick={onExit}>
                稍后再测
              </Button>
            </div>
          </Block>
        </div>
      </>
    );
  }

  const handleStartRecallFromPreview = () => {
    setPreviewedWordIds((prev) =>
      prev.includes(currentWord.id) ? prev : [...prev, currentWord.id]
    );
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isGrading || gradeResult) return;
    setIsGrading(true);

    try {
      const result = await gradeWord(currentWord, answers, settings.llm, effectiveSkipSet);
      setGradeResult(result);

      if (!result.allCorrect) {
        const remainingCount = queue.length - 1;
        const offset = computeRequeueOffset(result.errorRate, remainingCount);
        setPlannedOffset(offset);
      } else {
        setPlannedOffset(0);
      }
    } finally {
      setIsGrading(false);
    }
  };

  const handleManualOverride = (key: string) => {
    if (!gradeResult) return;
    const flip = (items: ItemGradeResult[]) =>
      items.map((item) =>
        item.key === key
          ? { ...item, isCorrect: true, feedback: '已手动标为通过' }
          : item
      );

    const updated = recomputeGradeSummary({
      ...gradeResult,
      meaningResults: flip(gradeResult.meaningResults),
      derivativeResults: flip(gradeResult.derivativeResults),
      synonymResults: flip(gradeResult.synonymResults),
      phraseResults: flip(gradeResult.phraseResults),
    });

    setGradeResult(updated);
    if (!updated.allCorrect) {
      const remainingCount = queue.length - 1;
      setPlannedOffset(computeRequeueOffset(updated.errorRate, remainingCount));
    } else {
      setPlannedOffset(0);
    }
  };

  const handleNext = () => {
    if (!gradeResult) return;

    onWordResult(currentWord.id, gradeResult.allCorrect, gradeResult.errorRate);

    const newlyPassedKeys = [
      ...gradeResult.meaningResults,
      ...gradeResult.derivativeResults,
      ...gradeResult.synonymResults,
      ...gradeResult.phraseResults,
    ]
      .filter((r) => r.isCorrect)
      .map((r) => r.key);

    const rest = queue.slice(1);

    if (gradeResult.allCorrect) {
      const nextPassed = passedIds.includes(currentWord.id)
        ? passedIds
        : [...passedIds, currentWord.id];
      setPassedIds(nextPassed);
      setQueue(rest);
    } else {
      if (newlyPassedKeys.length > 0) {
        setPassedItemsByWord((prev) => {
          const existing = prev[currentWord.id] || [];
          const merged = Array.from(new Set([...existing, ...newlyPassedKeys]));
          return { ...prev, [currentWord.id]: merged };
        });
      }

      const offset = Math.min(plannedOffset, rest.length);
      const nextQueue = [...rest];
      nextQueue.splice(offset, 0, currentWord);
      setQueue(nextQueue);
    }

    setAttemptCounter((c) => c + 1);
  };

  const renderItemMeta = (key: string) => {
    const r = resultLookup.get(key);
    if (!r) return { error: undefined, info: undefined };
    if (r.isCorrect) {
      return {
        error: undefined,
        info: `✓ 正确 · ${r.expected}`,
      };
    }
    return {
      error: (
        <div className="space-y-1">
          <div>
            ✗ {r.feedback || '有误或遗漏'} ｜ 标准：{r.expected}
          </div>
          {r.userInput.trim() && (
            <button
              type="button"
              onClick={() => handleManualOverride(key)}
              className="inline-flex items-center gap-1 rounded-full bg-green-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-green-700 active:opacity-70"
            >
              <Check className="h-3 w-3" />
              我意思对了，标为通过
            </button>
          )}
        </div>
      ),
      info: undefined,
    };
  };

  const remainingQueueCount = queue.length - 1;
  const requeueHint =
    gradeResult && !gradeResult.allCorrect
      ? remainingQueueCount === 0
        ? `剩余 ${gradeResult.totalCount - gradeResult.correctCount} 项未过，即将单独重练这几项`
        : `将在 ${plannedOffset} 个词后穿插重练，且仅推送本次答错的 ${gradeResult.totalCount - gradeResult.correctCount} 项`
      : null;

  return (
    <>
      <Navbar
        title={unit.name}
        subtitle={`阶段一 ${passedCount}/${totalWords} · 待练 ${queue.length}`}
        left={<NavbarBackLink text="返回" onClick={onExit} />}
      />

      <div className="k-content-wrap pb-10">
        <div className="px-4 pt-3">
          <Progressbar progress={progressRatio} />
        </div>

        {/* Word Hero Block */}
        <Block strong inset className="!my-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-3xl font-bold tracking-tight">{currentWord.word}</div>
              {currentWord.phonetic && (
                <div className="mt-0.5 font-mono text-sm opacity-55">{currentWord.phonetic}</div>
              )}
            </div>
            <Button
              tonal
              rounded
              className="!w-auto !px-3"
              onClick={() => speakWord(currentWord.word, settings.accent)}
            >
              <Volume2 className="h-5 w-5" />
            </Button>
          </div>

          {alreadyPassedSet.size > 0 && (
            <div className="mt-2.5 flex items-center gap-2 border-t border-black/10 pt-2.5 text-xs">
              <Badge colors={{ bg: 'bg-green-500' }}>错项定向重练</Badge>
              <span className="opacity-65">
                已掌握 {alreadyPassedSet.size} 项，本次仅需巩固剩余 {activeTotalCount} 项
              </span>
            </div>
          )}
        </Block>

        {/* First-Encounter Memory Preview Card */}
        {isPreviewMode ? (
          <div>
            <BlockTitle>先快速记忆，再进入默写</BlockTitle>
            <List strong inset>
              {currentWord.meanings.map((m, idx) => (
                <ListItem
                  key={`pm-${idx}`}
                  title={m.definitions.join('；')}
                  header={m.pos}
                />
              ))}
            </List>

            {settings.includeDerivatives && currentWord.derivatives.length > 0 && (
              <>
                <BlockTitle>派生词</BlockTitle>
                <List strong inset>
                  {currentWord.derivatives.map((d, idx) => (
                    <ListItem
                      key={`pd-${idx}`}
                      title={`${d.word}${d.pos ? ` (${d.pos})` : ''}`}
                      subtitle={d.meaning}
                    />
                  ))}
                </List>
              </>
            )}

            {settings.includeSynonyms && currentWord.synonyms.length > 0 && (
              <>
                <BlockTitle>同义词</BlockTitle>
                <List strong inset>
                  {currentWord.synonyms.map((s, idx) => (
                    <ListItem key={`ps-${idx}`} title={s.word} subtitle={s.meaning} />
                  ))}
                </List>
              </>
            )}

            {settings.includePhrases && currentWord.phrases.length > 0 && (
              <>
                <BlockTitle>常见词组</BlockTitle>
                <List strong inset>
                  {currentWord.phrases.map((p, idx) => (
                    <ListItem key={`pp-${idx}`} title={p.phrase} subtitle={p.meaning} />
                  ))}
                </List>
              </>
            )}

            <Block>
              <Button large rounded onClick={handleStartRecallFromPreview}>
                记住了，开始默写
              </Button>
            </Block>
          </div>
        ) : (
          <form ref={formRef} onSubmit={handleSubmit}>
            {/* 1. Meanings */}
            {activeMeanings.length > 0 && (
              <>
                <BlockTitle>全词性释义（多义项用逗号隔开）</BlockTitle>
                <List strong inset>
                  {activeMeanings.map(({ m, idx, key }) => {
                    const meta = renderItemMeta(key);
                    return (
                      <ListInput
                        key={key}
                        label={`${m.pos}（共 ${m.definitions.length} 项）`}
                        type="text"
                        disabled={Boolean(gradeResult)}
                        value={answers.meanings[String(idx)] || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            meanings: { ...prev.meanings, [String(idx)]: e.target.value },
                          }))
                        }
                        placeholder={`输入全部 ${m.definitions.length} 个释义`}
                        error={meta.error}
                        info={meta.info}
                      />
                    );
                  })}
                </List>
              </>
            )}

            {/* 2. Derivatives */}
            {activeDerivatives.length > 0 && (
              <>
                <BlockTitle>派生词释义</BlockTitle>
                <List strong inset>
                  {activeDerivatives.map(({ d, idx, key }) => {
                    const meta = renderItemMeta(key);
                    return (
                      <ListInput
                        key={key}
                        label={`${d.word}${d.pos ? ` (${d.pos})` : ''}`}
                        type="text"
                        disabled={Boolean(gradeResult)}
                        value={answers.derivatives[String(idx)] || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            derivatives: { ...prev.derivatives, [String(idx)]: e.target.value },
                          }))
                        }
                        placeholder="输入中文释义"
                        error={meta.error}
                        info={meta.info}
                      />
                    );
                  })}
                </List>
              </>
            )}

            {/* 3. Synonyms */}
            {activeSynonyms.length > 0 && (
              <>
                <BlockTitle>同义词释义</BlockTitle>
                <List strong inset>
                  {activeSynonyms.map(({ s, idx, key }) => {
                    const meta = renderItemMeta(key);
                    return (
                      <ListInput
                        key={key}
                        label={s.word}
                        type="text"
                        disabled={Boolean(gradeResult)}
                        value={answers.synonyms[String(idx)] || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            synonyms: { ...prev.synonyms, [String(idx)]: e.target.value },
                          }))
                        }
                        placeholder="输入中文释义"
                        error={meta.error}
                        info={meta.info}
                      />
                    );
                  })}
                </List>
              </>
            )}

            {/* 4. Phrases */}
            {activePhrases.length > 0 && (
              <>
                <BlockTitle>词组释义</BlockTitle>
                <List strong inset>
                  {activePhrases.map(({ p, idx, key }) => {
                    const meta = renderItemMeta(key);
                    return (
                      <ListInput
                        key={key}
                        label={p.phrase}
                        type="text"
                        disabled={Boolean(gradeResult)}
                        value={answers.phrases[String(idx)] || ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            phrases: { ...prev.phrases, [String(idx)]: e.target.value },
                          }))
                        }
                        placeholder="输入词组含义"
                        error={meta.error}
                        info={meta.info}
                      />
                    );
                  })}
                </List>
              </>
            )}

            {/* Grade Summary */}
            {gradeResult && (
              <Block strong inset className="!my-3">
                <div
                  className={`flex items-start gap-2.5 ${
                    gradeResult.allCorrect ? 'text-green-600' : 'text-red-500'
                  }`}
                >
                  {gradeResult.allCorrect ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex items-center justify-between font-semibold">
                      <span>
                        {gradeResult.allCorrect
                          ? '本词已全部过关'
                          : `本次答对 ${gradeResult.correctCount}/${gradeResult.totalCount} 项`}
                      </span>
                      <span className="text-xs font-normal opacity-65">
                        {gradeResult.usedLlm ? 'AI 判分' : '本地语义判分'}
                      </span>
                    </div>
                    {requeueHint && <div className="mt-0.5 text-xs">{requeueHint}</div>}
                  </div>
                </div>
              </Block>
            )}

            {/* Actions */}
            <Block className="space-y-2.5">
              {!gradeResult ? (
                <>
                  <Button large rounded type="submit" disabled={isGrading}>
                    {isGrading ? <Preloader className="!h-5 !w-5" /> : '提交判分'}
                  </Button>
                  <Button
                    large
                    rounded
                    clear
                    type="button"
                    disabled={isGrading}
                    onClick={() => handleSubmit()}
                  >
                    不会，直接看答案
                  </Button>
                </>
              ) : (
                <Button
                  large
                  rounded
                  type="button"
                  colors={gradeResult.allCorrect ? { fillBgIos: 'bg-green-500' } : undefined}
                  onClick={handleNext}
                >
                  {gradeResult.allCorrect
                    ? queue.length === 1
                      ? '完成阶段一'
                      : '下一个单词'
                    : '穿插继续，稍后仅重练错项'}
                </Button>
              )}
            </Block>
          </form>
        )}
      </div>
    </>
  );
};
