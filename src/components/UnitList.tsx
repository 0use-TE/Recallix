import React, { useMemo, useState } from 'react';
import {
  Badge,
  Block,
  Button,
  Card,
  Progressbar,
  Searchbar,
  Segmented,
  SegmentedButton,
} from 'konsta/react';
import { ChevronDown, ChevronRight, Volume2 } from 'lucide-react';
import { UnitProgress, VocabUnit } from '../types/vocab';
import { formatReviewStatus } from '../utils/ebbinghaus';
import { speakWord } from '../utils/audio';

interface UnitListProps {
  units: VocabUnit[];
  unitProgress: Record<string, UnitProgress>;
  effectiveNow: number;
  accent: 'en-US' | 'en-GB';
  onStartUnit: (unit: VocabUnit, mode: 'stage1' | 'stage2') => void;
}

const CATEGORIES = ['必考词', '基础词', '超纲词', '全部'] as const;
type CategoryFilter = (typeof CATEGORIES)[number];

export const UnitList: React.FC<UnitListProps> = ({
  units,
  unitProgress,
  effectiveNow,
  accent,
  onStartUnit,
}) => {
  const [expandedUnitId, setExpandedUnitId] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryFilter>('必考词');
  const [query, setQuery] = useState('');

  const filteredUnits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return units.filter((u) => {
      if (category !== '全部') {
        const uCat =
          u.category ||
          (u.name.includes('必考')
            ? '必考词'
            : u.name.includes('基础')
              ? '基础词'
              : u.name.includes('超纲')
                ? '超纲词'
                : '其他');
        if (uCat !== category) return false;
      }
      if (!q) return true;
      if (u.name.toLowerCase().includes(q) || u.title.toLowerCase().includes(q)) return true;
      return u.words.some((w) => w.word.toLowerCase().includes(q));
    });
  }, [units, category, query]);

  return (
    <div>
      {/* Native Konsta iOS Segmented Control */}
      <Block className="!my-3">
        <Segmented strong rounded>
          {CATEGORIES.map((cat) => (
            <SegmentedButton
              key={cat}
              active={category === cat}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </SegmentedButton>
          ))}
        </Segmented>
      </Block>

      {/* Native Konsta iOS Searchbar */}
      <div className="px-4 pb-2">
        <Searchbar
          placeholder="搜索单元或单词"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          onClear={() => setQuery('')}
          disableButton={false}
        />
      </div>

      {/* Unit Cards */}
      {filteredUnits.length === 0 ? (
        <Block strong inset className="text-center text-sm opacity-60">
          没有找到匹配的单元或单词
        </Block>
      ) : (
        filteredUnits.map((unit) => {
          const prog = unitProgress[unit.id];
          const passedCount = prog?.stage1PassedWordIds?.length || 0;
          const total = unit.words.length;
          const stage1Done = passedCount >= total && total > 0;
          const stage2Done = Boolean(prog?.stage2Completed);
          const reviewStatus = formatReviewStatus(prog, effectiveNow);
          const isExpanded = expandedUnitId === unit.id;
          const progressRatio = total > 0 ? Math.min(1, passedCount / total) : 0;

          return (
            <Card key={unit.id} className="!my-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-semibold">{unit.name}</span>
                    {stage2Done && (
                      <Badge colors={{ bg: reviewStatus.isDue ? 'bg-red-500' : 'bg-green-500' }}>
                        {reviewStatus.label}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs opacity-55">{unit.title}</div>
                </div>
                <span className="text-xs font-medium opacity-60">
                  {passedCount}/{total}
                </span>
              </div>

              <div className="mt-3">
                <Progressbar
                  progress={progressRatio}
                  colors={stage2Done ? { activeBgIos: 'bg-green-500' } : undefined}
                />
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setExpandedUnitId(isExpanded ? null : unit.id)}
                  className="inline-flex items-center gap-1 text-xs font-medium opacity-65"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                  词表（{total}）
                </button>

                <div className="flex items-center gap-2">
                  {stage1Done && (
                    <Button
                      small
                      rounded
                      tonal
                      onClick={() => onStartUnit(unit, 'stage2')}
                    >
                      阶段二
                    </Button>
                  )}
                  <Button
                    small
                    rounded
                    onClick={() => onStartUnit(unit, 'stage1')}
                  >
                    {stage2Done ? '复习' : passedCount > 0 && !stage1Done ? '继续' : '开始'}
                  </Button>
                </div>
              </div>

              {isExpanded && (
                <div className="mt-3 max-h-[380px] divide-y divide-black/10 overflow-y-auto border-t border-black/10 pt-2">
                  {unit.words.map((w) => {
                    const isWordPassed = prog?.stage1PassedWordIds?.includes(w.id);
                    return (
                      <div key={w.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{w.word}</span>
                            {w.phonetic && <span className="font-mono opacity-55">{w.phonetic}</span>}
                            <button
                              type="button"
                              onClick={() => speakWord(w.word, accent)}
                              className="p-0.5 text-[#007AFF]"
                            >
                              <Volume2 className="h-4 w-4" />
                            </button>
                          </div>
                          {isWordPassed && <span className="font-medium text-green-600">已过关</span>}
                        </div>
                        <div className="mt-1 space-y-0.5">
                          {w.meanings.map((m, i) => (
                            <div key={i}>
                              <span className="mr-1.5 font-semibold text-[#007AFF]">{m.pos}</span>
                              {m.definitions.join('；')}
                            </div>
                          ))}
                          {w.derivatives.length > 0 && (
                            <div className="opacity-60">
                              派生：{w.derivatives.map((d) => `${d.word} ${d.meaning}`).join(' · ')}
                            </div>
                          )}
                          {w.synonyms.length > 0 && (
                            <div className="opacity-60">
                              同义：{w.synonyms.map((s) => `${s.word} ${s.meaning}`).join(' · ')}
                            </div>
                          )}
                          {w.phrases.length > 0 && (
                            <div className="opacity-60">
                              词组：{w.phrases.map((p) => `${p.phrase} ${p.meaning}`).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
};
