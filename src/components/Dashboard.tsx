import React from 'react';
import { Badge, Block, BlockTitle, Button, List, ListItem } from 'konsta/react';
import { CheckCircle2 } from 'lucide-react';
import { UnitProgress, VocabUnit } from '../types/vocab';
import {
  EBBINGHAUS_INTERVALS_DAYS,
  formatReviewStatus,
  isUnitDueForReview,
} from '../utils/ebbinghaus';

interface DashboardProps {
  units: VocabUnit[];
  unitProgress: Record<string, UnitProgress>;
  effectiveNow: number;
  onStartUnit: (unit: VocabUnit, mode: 'stage1' | 'stage2') => void;
  onGoToUnits: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  units,
  unitProgress,
  effectiveNow,
  onStartUnit,
  onGoToUnits,
}) => {
  const dueUnits = units.filter((u) => isUnitDueForReview(unitProgress[u.id], effectiveNow));
  const passedUnits = units.filter((u) => unitProgress[u.id]?.stage2Completed);
  const totalWords = units.reduce((acc, u) => acc + u.words.length, 0);
  const masteredWords = units.reduce((acc, u) => {
    const p = unitProgress[u.id];
    if (p?.stage2Completed) return acc + u.words.length;
    return acc + (p?.stage1PassedWordIds?.length || 0);
  }, 0);

  const nextStudyUnit = units.find((u) => !unitProgress[u.id]?.stage2Completed) || units[0];
  const nextProg = nextStudyUnit ? unitProgress[nextStudyUnit.id] : undefined;
  const nextStage1Done =
    nextStudyUnit &&
    (nextProg?.stage1PassedWordIds?.length || 0) >= nextStudyUnit.words.length &&
    !nextProg?.stage2Completed;

  return (
    <div>
      {/* 3-Column Summary Inset Block */}
      <Block strong inset className="!my-4">
        <div className="grid grid-cols-3 divide-x divide-black/10 text-center">
          <div>
            <div className={`text-2xl font-bold ${dueUnits.length > 0 ? 'text-red-500' : ''}`}>
              {dueUnits.length}
            </div>
            <div className="mt-0.5 text-xs opacity-60">待复习</div>
          </div>
          <div>
            <div className="text-2xl font-bold">
              {passedUnits.length}
              <span className="text-sm font-normal opacity-50">/{units.length}</span>
            </div>
            <div className="mt-0.5 text-xs opacity-60">已通关单元</div>
          </div>
          <div>
            <div className="text-2xl font-bold">
              {masteredWords}
              <span className="text-sm font-normal opacity-50">/{totalWords}</span>
            </div>
            <div className="mt-0.5 text-xs opacity-60">已掌握词</div>
          </div>
        </div>
      </Block>

      {/* Today's Ebbinghaus Review List */}
      <BlockTitle className="flex items-center justify-between">
        <span>今日待复习</span>
        <span className="text-xs font-normal opacity-55">
          艾宾浩斯 {EBBINGHAUS_INTERVALS_DAYS.join('/')}天
        </span>
      </BlockTitle>
      <List strong inset>
        {dueUnits.length === 0 ? (
          <ListItem
            media={<CheckCircle2 className="h-6 w-6 text-green-500" />}
            title={passedUnits.length > 0 ? '今日复习已完成' : '暂无到期复习'}
            subtitle={
              passedUnits.length > 0
                ? '可在「设置」快进天数测试次日提醒'
                : '通关任意单元后自动排入复习计划'
            }
          />
        ) : (
          dueUnits.map((unit) => {
            const status = formatReviewStatus(unitProgress[unit.id], effectiveNow);
            return (
              <ListItem
                key={unit.id}
                link
                onClick={() => onStartUnit(unit, 'stage1')}
                title={unit.name}
                subtitle={`${status.label} · ${status.stageLabel}`}
                after={<Badge colors={{ bg: 'bg-red-500' }}>复习</Badge>}
              />
            );
          })
        )}
      </List>

      {/* Continue Learning */}
      {nextStudyUnit && (
        <>
          <BlockTitle className="flex items-center justify-between">
            <span>继续学习</span>
            <button
              type="button"
              onClick={onGoToUnits}
              className="text-xs font-medium text-[#007AFF]"
            >
              全部单元
            </button>
          </BlockTitle>
          <Block strong inset className="space-y-3">
            <div>
              <div className="text-base font-semibold">{nextStudyUnit.name}</div>
              <div className="mt-0.5 text-xs opacity-60">
                阶段一 {nextProg?.stage1PassedWordIds?.length || 0}/{nextStudyUnit.words.length} 词
                {nextStage1Done ? ' · 待阶段二通关测试' : ''}
              </div>
            </div>
            <Button
              large
              rounded
              colors={nextStage1Done ? { fillBgIos: 'bg-green-500' } : undefined}
              onClick={() => onStartUnit(nextStudyUnit, nextStage1Done ? 'stage2' : 'stage1')}
            >
              {nextStage1Done ? '开始阶段二通关测试' : '开始背诵'}
            </Button>
          </Block>
        </>
      )}

      {/* Passed Units Schedule */}
      {passedUnits.length > 0 && (
        <>
          <BlockTitle>复习排期</BlockTitle>
          <List strong inset>
            {passedUnits.map((unit) => {
              const status = formatReviewStatus(unitProgress[unit.id], effectiveNow);
              return (
                <ListItem
                  key={unit.id}
                  title={unit.name}
                  subtitle={status.stageLabel}
                  after={
                    <Badge colors={{ bg: status.isDue ? 'bg-red-500' : 'bg-green-500' }}>
                      {status.label}
                    </Badge>
                  }
                />
              );
            })}
          </List>
        </>
      )}
    </div>
  );
};
