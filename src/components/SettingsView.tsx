import React from 'react';
import {
  BlockFooter,
  BlockTitle,
  Button,
  List,
  ListButton,
  ListInput,
  ListItem,
  Segmented,
  SegmentedButton,
  Toggle,
} from 'konsta/react';
import { AppSettings } from '../types/vocab';
import { speakWord } from '../utils/audio';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onResetAllData: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onResetAllData,
}) => {
  return (
    <div>
      <BlockTitle>默写模式</BlockTitle>
      <List strong inset>
        <ListItem
          label
          title="新词先看记忆卡再默写"
          after={
            <Toggle
              component="div"
              checked={settings.showStudyCardFirst}
              onChange={() =>
                onUpdateSettings({
                  ...settings,
                  showStudyCardFirst: !settings.showStudyCardFirst,
                })
              }
            />
          }
        />
        <ListItem
          label
          title="考察派生词"
          after={
            <Toggle
              component="div"
              checked={settings.includeDerivatives}
              onChange={() =>
                onUpdateSettings({
                  ...settings,
                  includeDerivatives: !settings.includeDerivatives,
                })
              }
            />
          }
        />
        <ListItem
          label
          title="考察同义词"
          after={
            <Toggle
              component="div"
              checked={settings.includeSynonyms}
              onChange={() =>
                onUpdateSettings({
                  ...settings,
                  includeSynonyms: !settings.includeSynonyms,
                })
              }
            />
          }
        />
        <ListItem
          label
          title="考察常见词组"
          after={
            <Toggle
              component="div"
              checked={settings.includePhrases}
              onChange={() =>
                onUpdateSettings({
                  ...settings,
                  includePhrases: !settings.includePhrases,
                })
              }
            />
          }
        />
      </List>
      <BlockFooter>关闭记忆卡可直接盲默；按需开关派生词/同义词/词组可调节单题难度。</BlockFooter>

      <BlockTitle>发音</BlockTitle>
      <List strong inset>
        <ListItem
          label
          title="自动朗读单词"
          after={
            <Toggle
              component="div"
              checked={settings.autoPlayAudio}
              onChange={() =>
                onUpdateSettings({ ...settings, autoPlayAudio: !settings.autoPlayAudio })
              }
            />
          }
        />
        <ListItem
          title="口音"
          after={
            <Segmented strong rounded className="!w-32">
              <SegmentedButton
                active={settings.accent === 'en-US'}
                onClick={() => {
                  onUpdateSettings({ ...settings, accent: 'en-US' });
                  speakWord('acknowledge', 'en-US');
                }}
              >
                美音
              </SegmentedButton>
              <SegmentedButton
                active={settings.accent === 'en-GB'}
                onClick={() => {
                  onUpdateSettings({ ...settings, accent: 'en-GB' });
                  speakWord('acknowledge', 'en-GB');
                }}
              >
                英音
              </SegmentedButton>
            </Segmented>
          }
        />
      </List>

      <BlockTitle>大模型语义判分（可选）</BlockTitle>
      <List strong inset>
        <ListItem
          label
          title="启用 AI 判分"
          after={
            <Toggle
              component="div"
              checked={settings.llm.enabled}
              onChange={() =>
                onUpdateSettings({
                  ...settings,
                  llm: { ...settings.llm, enabled: !settings.llm.enabled },
                })
              }
            />
          }
        />
        {settings.llm.enabled && (
          <>
            <ListInput
              label="Base URL"
              type="text"
              value={settings.llm.baseUrl}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  llm: { ...settings.llm, baseUrl: e.target.value },
                })
              }
              placeholder="https://api.openai.com/v1"
            />
            <ListInput
              label="API Key"
              type="password"
              value={settings.llm.apiKey}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  llm: { ...settings.llm, apiKey: e.target.value },
                })
              }
              placeholder="sk-..."
            />
            <ListInput
              label="Model"
              type="text"
              value={settings.llm.model}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  llm: { ...settings.llm, model: e.target.value },
                })
              }
              placeholder="gpt-4o-mini / deepseek-chat"
            />
          </>
        )}
      </List>
      <BlockFooter>未启用或无 Key 时自动使用本地语义同义簇判分。</BlockFooter>

      <BlockTitle>艾宾浩斯调试</BlockTitle>
      <List strong inset>
        <ListItem title="时间快进" after={`+${settings.debugDayOffset} 天`} />
        <ListItem
          title={
            <div className="flex items-center gap-2 py-1">
              <Button
                small
                rounded
                tonal
                className="!w-auto"
                onClick={() =>
                  onUpdateSettings({ ...settings, debugDayOffset: settings.debugDayOffset + 1 })
                }
              >
                +1 天
              </Button>
              <Button
                small
                rounded
                tonal
                className="!w-auto"
                onClick={() =>
                  onUpdateSettings({ ...settings, debugDayOffset: settings.debugDayOffset + 3 })
                }
              >
                +3 天
              </Button>
              {settings.debugDayOffset > 0 && (
                <Button
                  small
                  rounded
                  clear
                  className="!ml-auto !w-auto !text-red-500"
                  onClick={() => onUpdateSettings({ ...settings, debugDayOffset: 0 })}
                >
                  恢复今天
                </Button>
              )}
            </div>
          }
        />
      </List>

      <List strong inset>
        <ListButton
          colors={{ textIos: 'text-red-500' }}
          onClick={() => {
            if (window.confirm('确定清空所有本地学习记录？')) {
              onResetAllData();
            }
          }}
        >
          重置本地数据
        </ListButton>
      </List>
    </div>
  );
};
