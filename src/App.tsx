import React, { useEffect, useState } from 'react';
import {
  App as KonstaApp,
  Block,
  Icon,
  Navbar,
  Page,
  Preloader,
  Tabbar,
  TabbarLink,
  ToolbarPane,
} from 'konsta/react';
import { BookOpen, Calendar, Settings } from 'lucide-react';
import { AppSettings, UnitProgress, VocabUnit, WordProgress } from './types/vocab';
import {
  clearAllLocalData,
  DEFAULT_SETTINGS,
  loadSettings,
  loadUnitProgress,
  loadWordProgress,
  saveSettings,
  saveUnitProgress,
  saveWordProgress,
} from './utils/storage';
import { getEffectiveNow, getNextReviewTimestamp } from './utils/ebbinghaus';
import { Dashboard } from './components/Dashboard';
import { UnitList } from './components/UnitList';
import { Stage1Study } from './components/Stage1Study';
import { Stage2Quiz } from './components/Stage2Quiz';
import { SettingsView } from './components/SettingsView';

type TabKey = 'home' | 'units' | 'settings';

interface ActiveSession {
  unitId: string;
  mode: 'stage1' | 'stage2';
}

export function App() {
  const [units, setUnits] = useState<VocabUnit[]>([]);
  const [loadingBook, setLoadingBook] = useState(true);
  const [unitProgress, setUnitProgress] = useState<Record<string, UnitProgress>>(() =>
    loadUnitProgress()
  );
  const [wordProgress, setWordProgress] = useState<Record<string, WordProgress>>(() =>
    loadWordProgress()
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [session, setSession] = useState<ActiveSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}redbook-2027.json`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load redbook-2027.json');
        return res.json();
      })
      .then((data: VocabUnit[]) => {
        if (!cancelled && Array.isArray(data)) {
          setUnits(data);
        }
      })
      .catch(() => {
        if (!cancelled) setUnits([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingBook(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => saveUnitProgress(unitProgress), [unitProgress]);
  useEffect(() => saveWordProgress(wordProgress), [wordProgress]);
  useEffect(() => saveSettings(settings), [settings]);

  const effectiveNow = getEffectiveNow(settings.debugDayOffset);
  const activeUnit = session ? units.find((u) => u.id === session.unitId) || null : null;

  const handleStartUnit = (unit: VocabUnit, mode: 'stage1' | 'stage2') => {
    setSession({ unitId: unit.id, mode });
  };

  const handleWordResult = (wordId: string, passed: boolean, errorRate: number) => {
    if (!session) return;
    const now = getEffectiveNow(settings.debugDayOffset);

    setWordProgress((prev) => {
      const existing = prev[wordId];
      return {
        ...prev,
        [wordId]: {
          wordId,
          stage1Passed: passed || Boolean(existing?.stage1Passed),
          attempts: (existing?.attempts || 0) + 1,
          errorCount: (existing?.errorCount || 0) + (passed ? 0 : 1),
          lastErrorRate: errorRate,
          lastReviewedAt: now,
          ebbinghausStage: existing?.ebbinghausStage || 0,
          nextReviewAt: existing?.nextReviewAt || null,
        },
      };
    });

    if (passed) {
      setUnitProgress((prev) => {
        const current = prev[session.unitId] || {
          unitId: session.unitId,
          stage1PassedWordIds: [],
          stage2Completed: false,
          ebbinghausStage: 0,
          lastPassedAt: null,
          nextReviewAt: null,
          reviewCount: 0,
        };
        const nextPassedIds = current.stage1PassedWordIds.includes(wordId)
          ? current.stage1PassedWordIds
          : [...current.stage1PassedWordIds, wordId];
        return {
          ...prev,
          [session.unitId]: {
            ...current,
            stage1PassedWordIds: nextPassedIds,
          },
        };
      });
    }
  };

  const handleUnitPassed = () => {
    if (!session) return;
    const now = getEffectiveNow(settings.debugDayOffset);

    setUnitProgress((prev) => {
      const current = prev[session.unitId] || {
        unitId: session.unitId,
        stage1PassedWordIds: activeUnit?.words.map((w) => w.id) || [],
        stage2Completed: false,
        ebbinghausStage: 0,
        lastPassedAt: null,
        nextReviewAt: null,
        reviewCount: 0,
      };
      const nextStage = current.ebbinghausStage + 1;
      const nextReviewAt = getNextReviewTimestamp(current.ebbinghausStage, now);

      return {
        ...prev,
        [session.unitId]: {
          ...current,
          stage1PassedWordIds: activeUnit?.words.map((w) => w.id) || current.stage1PassedWordIds,
          stage2Completed: true,
          ebbinghausStage: nextStage,
          lastPassedAt: now,
          nextReviewAt,
          reviewCount: current.reviewCount + 1,
        },
      };
    });
  };

  const handleResetAll = () => {
    clearAllLocalData();
    setUnitProgress({});
    setWordProgress({});
    setSettings(DEFAULT_SETTINGS);
    setSession(null);
    setActiveTab('home');
  };

  const pageTitle = activeTab === 'home' ? '今天' : activeTab === 'units' ? '词书' : '设置';

  return (
    <KonstaApp theme="ios" safeAreas>
      <Page>
        {loadingBook ? (
          <Block className="flex min-h-[70vh] flex-col items-center justify-center gap-3 text-center">
            <Preloader />
            <div className="text-sm opacity-60">正在加载 2027 考研红宝书...</div>
          </Block>
        ) : session && activeUnit ? (
          session.mode === 'stage1' ? (
            <Stage1Study
              unit={activeUnit}
              initialPassedWordIds={unitProgress[activeUnit.id]?.stage1PassedWordIds || []}
              settings={settings}
              onWordResult={handleWordResult}
              onStage1Complete={() => setSession({ unitId: activeUnit.id, mode: 'stage2' })}
              onExit={() => setSession(null)}
            />
          ) : (
            <Stage2Quiz
              unit={activeUnit}
              allUnits={units}
              settings={settings}
              onUnitPassed={handleUnitPassed}
              onExit={() => setSession(null)}
            />
          )
        ) : (
          <>
            <Navbar
              title={pageTitle}
              large
              right={
                settings.debugDayOffset > 0 ? (
                  <span className="mr-2 rounded-full bg-orange-500/15 px-2.5 py-0.5 text-xs font-semibold text-orange-600">
                    +{settings.debugDayOffset}天
                  </span>
                ) : undefined
              }
            />

            <div className="k-content-wrap pb-24">
              {activeTab === 'home' ? (
                <Dashboard
                  units={units}
                  unitProgress={unitProgress}
                  effectiveNow={effectiveNow}
                  onStartUnit={handleStartUnit}
                  onGoToUnits={() => setActiveTab('units')}
                />
              ) : activeTab === 'units' ? (
                <UnitList
                  units={units}
                  unitProgress={unitProgress}
                  effectiveNow={effectiveNow}
                  accent={settings.accent}
                  onStartUnit={handleStartUnit}
                />
              ) : (
                <SettingsView
                  settings={settings}
                  onUpdateSettings={setSettings}
                  onResetAllData={handleResetAll}
                />
              )}
            </div>

            <Tabbar labels icons className="fixed bottom-0 left-0 z-40">
              <ToolbarPane>
                <TabbarLink
                  active={activeTab === 'home'}
                  onClick={() => setActiveTab('home')}
                  icon={<Icon ios={<Calendar className="h-6 w-6" />} />}
                  label="今天"
                />
                <TabbarLink
                  active={activeTab === 'units'}
                  onClick={() => setActiveTab('units')}
                  icon={<Icon ios={<BookOpen className="h-6 w-6" />} />}
                  label="词书"
                />
                <TabbarLink
                  active={activeTab === 'settings'}
                  onClick={() => setActiveTab('settings')}
                  icon={<Icon ios={<Settings className="h-6 w-6" />} />}
                  label="设置"
                />
              </ToolbarPane>
            </Tabbar>
          </>
        )}
      </Page>
    </KonstaApp>
  );
}

export default App;
