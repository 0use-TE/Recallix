import { UnitProgress } from '../types/vocab';

// Classic Ebbinghaus review intervals in days
export const EBBINGHAUS_INTERVALS_DAYS = [1, 2, 4, 7, 15, 30];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getEffectiveNow(debugDayOffset = 0): number {
  return Date.now() + debugDayOffset * MS_PER_DAY;
}

export function getNextReviewTimestamp(currentStage: number, nowMs: number): number {
  const idx = Math.min(Math.max(currentStage, 0), EBBINGHAUS_INTERVALS_DAYS.length - 1);
  const days = EBBINGHAUS_INTERVALS_DAYS[idx];
  return nowMs + days * MS_PER_DAY;
}

export function isUnitDueForReview(progress: UnitProgress | undefined, nowMs: number): boolean {
  if (!progress || !progress.stage2Completed || !progress.nextReviewAt) {
    return false;
  }
  return nowMs >= progress.nextReviewAt;
}

export function formatReviewStatus(progress: UnitProgress | undefined, nowMs: number): {
  label: string;
  isDue: boolean;
  daysOverdue: number;
  stageLabel: string;
} {
  if (!progress || !progress.stage2Completed || !progress.nextReviewAt) {
    return {
      label: '未进入复习曲线',
      isDue: false,
      daysOverdue: 0,
      stageLabel: '未通关',
    };
  }

  const stageNum = Math.min(progress.ebbinghausStage, EBBINGHAUS_INTERVALS_DAYS.length);
  const intervalDays =
    EBBINGHAUS_INTERVALS_DAYS[
      Math.min(Math.max(progress.ebbinghausStage - 1, 0), EBBINGHAUS_INTERVALS_DAYS.length - 1)
    ];
  const stageLabel = `第 ${stageNum} 轮（${intervalDays}天节点）`;

  const diffMs = progress.nextReviewAt - nowMs;
  if (diffMs <= 0) {
    const daysOverdue = Math.floor(Math.abs(diffMs) / MS_PER_DAY);
    return {
      label: daysOverdue > 0 ? `已逾期 ${daysOverdue} 天` : '今日待复习',
      isDue: true,
      daysOverdue,
      stageLabel,
    };
  }

  const daysLeft = Math.ceil(diffMs / MS_PER_DAY);
  return {
    label: `${daysLeft} 天后复习`,
    isDue: false,
    daysOverdue: 0,
    stageLabel,
  };
}

/**
 * Interleaved re-queue offset for Stage 1 based on error severity.
 * Always spaces missed words several words apart (3~10) so the user
 * never gets the same word back-to-back and genuinely interleaves recall.
 */
export function computeRequeueOffset(errorRate: number, remainingQueueLength: number): number {
  if (remainingQueueLength === 0) return 0;
  if (remainingQueueLength <= 2) return remainingQueueLength;

  let desired: number;
  if (errorRate >= 0.6) {
    desired = 3 + Math.floor(Math.random() * 2); // 3~4 words later
  } else if (errorRate >= 0.3) {
    desired = 5 + Math.floor(Math.random() * 3); // 5~7 words later
  } else {
    desired = 7 + Math.floor(Math.random() * 4); // 7~10 words later
  }

  return Math.min(desired, remainingQueueLength);
}
