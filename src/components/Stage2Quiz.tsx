import React, { useMemo, useState } from 'react';
import {
  Block,
  Button,
  List,
  ListItem,
  Navbar,
  NavbarBackLink,
  Progressbar,
} from 'konsta/react';
import { CheckCircle2, Volume2, XCircle } from 'lucide-react';
import { AppSettings, VocabUnit } from '../types/vocab';
import { buildStage2Questions, Stage2Question } from '../utils/distractors';
import { speakWord } from '../utils/audio';

interface Stage2QuizProps {
  unit: VocabUnit;
  allUnits: VocabUnit[];
  settings: AppSettings;
  onUnitPassed: () => void;
  onExit: () => void;
}

export const Stage2Quiz: React.FC<Stage2QuizProps> = ({
  unit,
  allUnits,
  settings,
  onUnitPassed,
  onExit,
}) => {
  const initialQuestions = useMemo(
    () => buildStage2Questions(unit, allUnits),
    [unit, allUnits]
  );

  const [queue, setQueue] = useState<Stage2Question[]>(initialQuestions);
  const [clearedCount, setClearedCount] = useState(0);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isCompleted, setIsCompleted] = useState(false);

  const current = queue[0] || null;
  const total = unit.words.length;
  const progressRatio = total > 0 ? Math.min(1, clearedCount / total) : 0;

  const handleSelect = (option: string) => {
    if (selectedOption || !current) return;
    setSelectedOption(option);

    const isRight = option.toLowerCase() === current.word.word.toLowerCase();
    if (!isRight) {
      setWrongAttempts((w) => w + 1);
    }

    if (settings.autoPlayAudio) {
      speakWord(current.word.word, settings.accent);
    }
  };

  const handleNext = () => {
    if (!current || !selectedOption) return;
    const isRight = selectedOption.toLowerCase() === current.word.word.toLowerCase();
    const rest = queue.slice(1);

    if (isRight) {
      setClearedCount((c) => c + 1);
      if (rest.length === 0) {
        setIsCompleted(true);
        onUnitPassed();
      } else {
        setQueue(rest);
      }
    } else {
      setQueue([...rest, current]);
    }
    setSelectedOption(null);
  };

  if (isCompleted) {
    return (
      <>
        <Navbar
          title={unit.name}
          left={<NavbarBackLink text="返回" onClick={onExit} />}
        />
        <div className="k-content-wrap">
          <Block strong inset className="mt-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-green-500" />
            <h2 className="mt-3 text-xl font-bold">{unit.name} 已通关</h2>
            <p className="mt-1.5 text-sm opacity-60">
              共 {total} 词 · 失误 {wrongAttempts} 次 · 已排入艾宾浩斯曲线（1天后复习）
            </p>
            <div className="mt-6">
              <Button large rounded onClick={onExit}>
                完成
              </Button>
            </div>
          </Block>
        </div>
      </>
    );
  }

  if (!current) return null;

  const isCorrect =
    selectedOption !== null &&
    selectedOption.toLowerCase() === current.word.word.toLowerCase();

  return (
    <>
      <Navbar
        title={unit.name}
        subtitle={`阶段二 ${clearedCount}/${total}`}
        left={<NavbarBackLink text="返回" onClick={onExit} />}
      />

      <div className="k-content-wrap pb-10">
        <div className="px-4 pt-3">
          <Progressbar progress={progressRatio} colors={{ activeBgIos: 'bg-green-500' }} />
        </div>

        {/* Partial Meaning Prompt */}
        <Block strong inset className="!my-4 py-6 text-center">
          <div className="text-xs opacity-55">根据部分释义选择对应单词</div>
          <div className="mt-3 flex items-baseline justify-center gap-2">
            <span className="font-mono text-sm font-semibold text-[#007AFF]">
              {current.promptPos}
            </span>
            <span className="text-2xl font-bold">{current.promptMeaning}</span>
          </div>
        </Block>

        {/* 4 Choice Rows */}
        <List strong inset>
          {current.options.map((opt) => {
            const isTarget = opt.toLowerCase() === current.word.word.toLowerCase();
            const isPicked = selectedOption === opt;

            let textClass = '';
            if (selectedOption) {
              if (isTarget) textClass = 'text-green-600 font-semibold';
              else if (isPicked) textClass = 'text-red-500 font-semibold';
              else textClass = 'opacity-40';
            }

            return (
              <ListItem
                key={opt}
                link={!selectedOption}
                chevron={false}
                onClick={() => handleSelect(opt)}
                title={<span className={textClass}>{opt}</span>}
                after={
                  selectedOption ? (
                    isTarget ? (
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                    ) : isPicked ? (
                      <XCircle className="h-5 w-5 text-red-500" />
                    ) : undefined
                  ) : undefined
                }
              />
            );
          })}
        </List>

        {/* Answer Reveal */}
        {selectedOption && (
          <>
            <Block strong inset className="!my-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold">{current.word.word}</span>
                  <span className="font-mono opacity-55">{current.word.phonetic}</span>
                  <button
                    type="button"
                    onClick={() => speakWord(current.word.word, settings.accent)}
                    className="p-1 text-[#007AFF]"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
                {!isCorrect && <span className="font-semibold text-red-500">稍后重测</span>}
              </div>
              <div className="mt-1.5 space-y-0.5">
                {current.word.meanings.map((m, i) => (
                  <div key={i}>
                    <span className="mr-1.5 font-semibold text-[#007AFF]">{m.pos}</span>
                    {m.definitions.join('；')}
                  </div>
                ))}
              </div>
            </Block>

            <Block>
              <Button large rounded onClick={handleNext}>
                {isCorrect && queue.length === 1 ? '查看通关结果' : '下一题'}
              </Button>
            </Block>
          </>
        )}
      </div>
    </>
  );
};
