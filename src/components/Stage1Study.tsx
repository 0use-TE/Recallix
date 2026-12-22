import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Block,
  BlockTitle,
  Button,
  List,
  ListInput,
  Navbar,
  NavbarBackLink,
  Preloader,
  Progressbar,
} from 'konsta/react';
import { CheckCircle2, Volume2, XCircle } from 'lucide-react';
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

  const [answers, setAnswers] = useState<Stage1Answers>(EMPTY_ANSWERS);
  const [gradeResult, setGradeResult] = useState<WordGradeResult | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [requeueInfo, setRequeueInfo] = useState<string | null>(null);
  const [attemptCounter, setAttemptCounter] = useState(0);

  const formRef = useRef<HTMLFormElement | null>(null);

  const currentWord = queue[0] || null;
  const totalWords = unit.words.length;
  const passedCount = passedIds.length;
  const progressRatio = totalWords > 0 ? Math.min(1, passedCount / totalWords) : 0;

  useEffect(() => {
    if (currentWord && settings.autoPlayAudio) {
      speakWord(currentWord.word, settings.accent);
    }
    setAnswers(EMPTY_ANSWERS);
    setGradeResult(null);
    setRequeueInfo(null);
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

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isGrading || gradeResult) return;
    setIsGrading(true);

    try {
      const result = await gradeWord(currentWord, answers, settings.llm);
      setGradeResult(result);
      onWordResult(currentWord.id, result.allCorrect, result.errorRate);

      if (!result.allCorrect) {
        const remainingCount = queue.length - 1;
        const offset = computeRequeueOffset(result.errorRate, remainingCount);
        const pct = Math.round(result.errorRate * 100);
        setRequeueInfo(
          remainingCount === 0
            ? `错误率 ${pct}% · 即将立即重练`
            : `错误率 ${pct}% · 已安排在 ${offset} 词后重练`
        );
      } else {
        setRequeueInfo(null);
      }
    } finally {
      setIsGrading(false);
    }
  };

  const handleNext = () => {
    if (!gradeResult) return;
    const rest = queue.slice(1);
    if (gradeResult.allCorrect) {
      const nextPassed = passedIds.includes(currentWord.id)
        ? passedIds
        : [...passedIds, currentWord.id];
      setPassedIds(nextPassed);
      setQueue(rest);
    } else {
      const offset = computeRequeueOffset(gradeResult.errorRate, rest.length);
      const nextQueue = [...rest];
      nextQueue.splice(offset, 0, currentWord);
      setQueue(nextQueue);
    }
    setAttemptCounter((c) => c + 1);
  };

  const getItemMeta = (key: string) => {
    const r = resultLookup.get(key);
    if (!r) return { error: undefined, info: undefined };
    if (r.isCorrect) {
      return {
        error: undefined,
        info: `✓ 正确 · ${r.expected}`,
      };
    }
    return {
      error: `✗ ${r.feedback || '有误或遗漏'} ｜ 标准：${r.expected}`,
      info: undefined,
    };
  };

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
        <Block strong inset className="!my-3 flex items-center justify-between">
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
        </Block>

        <form ref={formRef} onSubmit={handleSubmit}>
          {/* 1. Meanings */}
          <BlockTitle>全词性释义（多义项用逗号隔开）</BlockTitle>
          <List strong inset>
            {currentWord.meanings.map((m, idx) => {
              const key = `m-${idx}`;
              const meta = getItemMeta(key);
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

          {/* 2. Derivatives */}
          {currentWord.derivatives.length > 0 && (
            <>
              <BlockTitle>派生词释义</BlockTitle>
              <List strong inset>
                {currentWord.derivatives.map((d, idx) => {
                  const key = `d-${idx}`;
                  const meta = getItemMeta(key);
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
          {currentWord.synonyms.length > 0 && (
            <>
              <BlockTitle>同义词释义</BlockTitle>
              <List strong inset>
                {currentWord.synonyms.map((s, idx) => {
                  const key = `s-${idx}`;
                  const meta = getItemMeta(key);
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
          {currentWord.phrases.length > 0 && (
            <>
              <BlockTitle>词组释义</BlockTitle>
              <List strong inset>
                {currentWord.phrases.map((p, idx) => {
                  const key = `p-${idx}`;
                  const meta = getItemMeta(key);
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
                        ? '全项通过，该词已过关'
                        : `答对 ${gradeResult.correctCount}/${gradeResult.totalCount} 项`}
                    </span>
                    <span className="text-xs font-normal opacity-65">
                      {gradeResult.usedLlm ? 'AI 判分' : '本地语义判分'}
                    </span>
                  </div>
                  {requeueInfo && <div className="mt-0.5 text-xs">{requeueInfo}</div>}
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
                  : '继续练习'}
              </Button>
            )}
          </Block>
        </form>
      </div>
    </>
  );
};
