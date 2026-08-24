// App.tsx · 主菜单（背景呼吸 + 粒子 + 三国令标题 + 剑光 + 双股剑 + 左下角按钮）

import { lazy, Suspense, useState, useEffect, useMemo, useRef, useCallback, type ReactNode, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { assetUrl } from '@/lib/assetUrl';
import { SCENARIOS, type Scenario } from '@/content/scenarios';
import { avatarUrl, getCharacterAsset, portraitUrl } from '@/content/portrait';
import type { CharacterArchive } from '@/content/characterArchive';
import type { OfficerCandidate } from '@/content/officerCandidates';
import { getCity } from '@/content/cityData';
import { getFormationReference, getPolicyReference } from '@/content/san14Reference';
import GameScreen from '@/ui/screens/GameScreenReset';
import SaveSelectScreen from '@/ui/screens/SaveSelectScreen';
import PlaythroughHubScreen from '@/ui/screens/PlaythroughHubScreen';
import PromptStudioScreen from '@/ui/screens/PromptStudioScreen';
import VariableStudioScreen from '@/ui/screens/VariableStudioScreen';
import MemoryStudioScreen from '@/ui/screens/MemoryStudioScreen';
import { useGame, type CharacterSetup } from '@/ui/hooks/useGame';
import { BrowserModelGateway } from '@/engine/llm/BrowserModelGateway';
import type { ApiConfig, ApiProviderId } from '@/engine/llm/types';
import { dbDelete, dbGetAll, dbPut } from '@/storage/indexeddb';
import { defaultSettingsProfile, loadSettings, saveSettings, type SettingsProfile } from '@/storage/settingsRepository';
import { clearCustomOpeningDraft, defaultCustomOpeningDraft, loadCustomOpeningDraft, saveCustomOpeningDraft, type CustomOpeningDraft } from '@/storage/openingDraftRepository';
import { defaultLoreProfile, exportLoreProfile, loadLoreProfile, normalizeLoreProfile, saveLoreProfile, type LoreBook, type LoreProfile } from '@/storage/loreRepository';
import type { LoreEntry } from '@/engine/lore/loreRuntime';
import { Monitor, Volume2, KeyRound, BookOpen, SlidersHorizontal, Image as ImageIcon, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Eye, EyeOff, RefreshCw, Plug, Trash2, Server, Brain, MessageSquare, Globe, Settings, Crown, Sword, UserPlus, X, MapPin, Users, type LucideIcon } from 'lucide-react';
import { CommandRegistry } from '@/ui/commands/commandRegistry';
import { AdvisorOrb } from '@/ui/components/AdvisorOrb';
import { TacticReferenceList } from '@/ui/components/TacticReferenceList';
import { listRecentCommandReceipts, type RecentCommandReceipt } from '@/storage/commandHistory';

const Map3DProbeScreen = lazy(() => import('@/ui/screens/Map3DProbeScreen'));

// 4 个角的 SVG path（同 path，靠 CSS rotate 转到四角）
const CORNER_PATH = "M32,32C14.355,32,0,17.645,0,0h.985c0,17.102,13.913,31.015,31.015,31.015v.985Z";

type Screen = 'menu' | 'create' | 'load' | 'settings' | 'exit' | 'character' | 'lord' | 'officer' | 'custom' | 'hub' | 'prompt' | 'variablePrompt' | 'variables' | 'memory' | 'mapProbe' | 'game';
type EntryCommandId = 'play.open' | 'prompt.open' | 'memory.open' | 'variables.open' | 'map.open' | 'settings.open' | 'home.open';
type EntryCommandContext = { saveId?: string; source: 'hub' | 'shortcut' | 'orb' };
type PageTransitionPhase = 'idle' | 'covering' | 'revealing';

const PRINCIPLES = ['王道', '霸道', '我道', '割据', '名利', '礼教'] as const;

function personalityClass(color: string) {
  return color === '金'
    ? 'border-[#d8bc79]/70 bg-[#d8bc79]/15 text-[#f3d58c]'
    : color === '蓝'
      ? 'border-[#5b8fc4]/60 bg-[#315b86]/20 text-[#a9cbed]'
      : 'border-[#b7564b]/65 bg-[#7d2f2a]/20 text-[#f0aaa0]';
}

const SCENARIO_HEROES: Record<string, { name: string; left: string; top: string }[]> = {
  '184': [
    { name: '何进', left: '48%', top: '42%' },
    { name: '张角', left: '62%', top: '40%' },
  ],
};

// 系统设置左侧 6 类选项
const SETTINGS_TABS = [
  { id: 'display', label: '显示', icon: Monitor, hint: '画面 / 字体' },
  { id: 'audio', label: '音效', icon: Volume2, hint: '音量 / 音效' },
  { id: 'api', label: 'API配置', icon: KeyRound, hint: '模型 / 密钥' },
  { id: 'worldbook', label: '世界书', icon: BookOpen, hint: 'Lore 条目' },
  { id: 'preset', label: '预设', icon: SlidersHorizontal, hint: 'Prompt 装配' },
  { id: 'image', label: '文生图', icon: ImageIcon, hint: '图像生成' },
] as const;

type SettingsTabId = (typeof SETTINGS_TABS)[number]['id'];

// 各设置 tab 对应的角色立绘（API 页无立绘）
const TAB_PORTRAITS: Partial<Record<SettingsTabId, string>> = {
  display: portraitUrl('刘备'),
  audio: portraitUrl('孙权'),
  worldbook: portraitUrl('郭嘉'),
  preset: portraitUrl('曹操'),
  image: portraitUrl('李儒'),
};

// API 服务商预设模板（添加时选一个，生成默认配置）
const PROVIDER_PRESETS = [
  { type: 'openai', name: '通用 OpenAI 兼容', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', icon: Server, desc: '适用于大多数兼容 OpenAI 协议的服务', recommended: true },
  { type: 'openai', name: 'GLM 智谱', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', icon: Brain, desc: '智谱 GLM 系列' },
  { type: 'anthropic', name: 'Anthropic Claude', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-6', icon: MessageSquare, desc: '擅长长文本与复杂推理' },
  { type: 'custom', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash', icon: Globe, desc: 'OpenAI 兼容入口，支持多模态' },
  { type: 'custom', name: '自定义', baseUrl: '', model: '', icon: Settings, desc: '手动填写所有字段' },
] as const;

// 一个服务商配置的完整字段
type ProviderItem = {
  id: string; name: string; provider: ApiProviderId; baseUrl: string; apiKey: string; model: string;
  stream: boolean; webSearch: boolean; contextSize: number; maxTokens: number; temperature: number; topP: number;
};

// 预设的 Prompt 装配条目
type PresetPrompt = { id: string; name: string; role: string; enabled: boolean; position: string };
// 一个预设 = 采样参数组 + Prompt 装配方案
type PresetItem = {
  id: string; name: string;
  temperature: number; topP: number; contextSize: number; maxTokens: number;
  prompts: PresetPrompt[];
};

function App() {
  const [screen, setScreenState] = useState<Screen>('menu');
  const [pageTransition, setPageTransition] = useState<PageTransitionPhase>('idle');
  const transitionTimersRef = useRef<number[]>([]);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('display');
  const [selectedScenarioId, setSelectedScenarioId] = useState('184');
  const [settingsReturnScreen, setSettingsReturnScreen] = useState<Screen>('menu');
  const [saveId, setSaveId] = useState<string>();
  const [entryNotice, setEntryNotice] = useState<string>();
  const [recentCommandReceipt, setRecentCommandReceipt] = useState<RecentCommandReceipt>();
  const game = useGame(saveId);

  // 所有 Screen 切换走同一段黑场，避免页面组件各自处理动画而产生闪屏。
  const setScreen = useCallback((next: Screen) => {
    transitionTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    transitionTimersRef.current = [];
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setScreenState(next);
      return;
    }
    setPageTransition('covering');
    const commitTimer = window.setTimeout(() => {
      setScreenState(next);
      setPageTransition('revealing');
      const finishTimer = window.setTimeout(() => setPageTransition('idle'), 280);
      transitionTimersRef.current = [finishTimer];
    }, 220);
    transitionTimersRef.current = [commitTimer];
  }, []);

  useEffect(() => () => transitionTimersRef.current.forEach((timer) => window.clearTimeout(timer)), []);

  useEffect(() => {
    if (pageTransition === 'idle') delete document.documentElement.dataset.pageTransition;
    else document.documentElement.dataset.pageTransition = pageTransition;
  }, [pageTransition]);

  useEffect(() => {
    const forward = new Audio(assetUrl('sounds/ui/click.wav'));
    const backward = new Audio(assetUrl('sounds/ui/click_return.wav'));
    forward.preload = 'auto';
    backward.preload = 'auto';
    forward.volume = 0.42;
    backward.volume = 0.42;
    const onClick = (event: MouseEvent) => {
      const control = (event.target as HTMLElement | null)?.closest<HTMLElement>('button, [role="button"], [role="menuitem"]');
      if (!control || control.matches(':disabled')) return;
      const label = `${control.getAttribute('aria-label') ?? ''} ${control.getAttribute('title') ?? ''} ${control.innerText ?? ''}`;
      const sound = /返回|回退|关闭|取消|撤回|退出|上一步/.test(label) ? backward : forward;
      sound.currentTime = 0;
      void sound.play().catch(() => {});
    };
    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      forward.pause();
      backward.pause();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    if (!saveId) { setRecentCommandReceipt(undefined); return () => { disposed = true; }; }
    void listRecentCommandReceipts(saveId).then((receipts) => { if (!disposed) setRecentCommandReceipt(receipts[0]); }).catch(() => { if (!disposed) setRecentCommandReceipt(undefined); });
    return () => { disposed = true; };
  }, [saveId, game.currentRevision]);

  useEffect(() => {
    void loadSettings().then((settings) => {
      const root = document.documentElement;
      root.dataset.gameTheme = settings.display.theme;
      root.style.setProperty('--game-font-scale', `${settings.display.gameFontScale}%`);
      root.style.setProperty('--system-font-scale', `${settings.display.systemFontScale}%`);
      root.style.setProperty('--game-font-family', settings.display.gameFont);
      const audio = document.getElementById('bgm') as HTMLAudioElement | null;
      if (audio) {
        audio.volume = settings.audio.bgmVolume / 100;
        audio.muted = !settings.audio.bgmEnabled;
      }
    }).catch(() => {});
  }, [screen]);

  const openSettings = useCallback((returnTo: Screen) => {
    setSettingsReturnScreen(returnTo);
    setScreen('settings');
  }, [setScreen]);

  const entryCommands = useMemo(() => {
    const registry = new CommandRegistry<EntryCommandContext>();
    const requiresSave = (context: EntryCommandContext) => context.saveId ? true : '请先选择一个已保存周目。';
    registry.register({ id: 'play.open', label: '进入叙事', available: requiresSave, handler: () => setScreen('game') });
    registry.register({ id: 'prompt.open', label: '提示词', available: requiresSave, handler: () => setScreen('prompt') });
    registry.register({ id: 'memory.open', label: '记忆系统', available: requiresSave, handler: () => setScreen('memory') });
    registry.register({ id: 'variables.open', label: '变量系统', available: requiresSave, handler: () => setScreen('variables') });
    registry.register({ id: 'map.open', label: '战略地图', available: () => '战略地图正在重构，暂未开放。', handler: () => undefined });
    registry.register({ id: 'settings.open', label: '系统设置', available: requiresSave, handler: () => openSettings('hub') });
    registry.register({ id: 'home.open', label: '返回主菜单', handler: () => setScreen('menu') });
    return registry;
  }, [openSettings, setScreen]);

  const dispatchEntryCommand = useCallback(async (id: EntryCommandId, source: EntryCommandContext['source'] = 'hub') => {
    try {
      setEntryNotice(undefined);
      await entryCommands.dispatch(id, { saveId, source });
    } catch (error) {
      setEntryNotice(error instanceof Error ? error.message : '当前功能不可用。');
    }
  }, [entryCommands, saveId]);

  const orbScreens: Screen[] = ['hub', 'prompt', 'variablePrompt', 'variables', 'memory', 'mapProbe', 'game'];
  const shouldShowAdvisorOrb = Boolean(saveId && game.ready && game.currentSaveId === saveId && (orbScreens.includes(screen) || (screen === 'settings' && (settingsReturnScreen === 'hub' || settingsReturnScreen === 'game'))));
  const advisorOrb = shouldShowAdvisorOrb && saveId ? <AdvisorOrb saveId={saveId} state={game.state} revision={game.currentRevision} recentReceipt={recentCommandReceipt} onCommitProposal={game.commitAgentProposal} /> : null;

  // BGM 只属于主菜单和开局向导；进入周目中枢后立即停止并归零播放位置。
  useEffect(() => {
    const audio = document.getElementById('bgm') as HTMLAudioElement | null;
    if (!audio) return;
    const allowed = screen === 'menu' || screen === 'create' || screen === 'character' || screen === 'lord' || screen === 'officer' || screen === 'custom'
      || (screen === 'settings' && settingsReturnScreen !== 'hub' && settingsReturnScreen !== 'game');
    if (!allowed) {
      audio.pause();
      audio.currentTime = 0;
      return;
    }
    const tryPlay = () => { audio.play().catch(() => {}); };
    tryPlay();
    const onInteract = () => { tryPlay(); window.removeEventListener('click', onInteract); window.removeEventListener('keydown', onInteract); };
    window.addEventListener('click', onInteract);
    window.addEventListener('keydown', onInteract);
    return () => { window.removeEventListener('click', onInteract); window.removeEventListener('keydown', onInteract); };
  }, [screen, settingsReturnScreen]);

  // 系统设置：背景图虚化 + 四周暗中间亮渐进（参考异界转生录设置页）
  if (screen === 'settings') {
    return (
      <><SettingsScreen
        tab={settingsTab}
        onTab={setSettingsTab}
        bgmAllowed={settingsReturnScreen !== 'hub' && settingsReturnScreen !== 'game'}
        onBack={() => setScreen(settingsReturnScreen)}
      />{advisorOrb}</>
    );
  }

  // 开局向导第一步：剧本选择
  if (screen === 'create') {
    return (
      <ScenarioSelectScreen
        onBack={() => setScreen('menu')}
        onEnter={(id) => { setSelectedScenarioId(id); setScreen('character'); }}
      />
    );
  }

  // 开局向导第二步：选择扮演方式
  if (screen === 'character') {
    return (
      <CharacterSelectScreen
        scenarioId={selectedScenarioId}
        onBack={() => setScreen('create')}
        onSelect={(type) => { if (type === 'lord') setScreen('lord'); else if (type === 'officer') setScreen('officer'); else setScreen('custom'); }}
      />
    );
  }

  // 开局向导第三步（君主线）：选君主
  if (screen === 'lord') {
    return (
      <LordSelectScreen
        scenarioId={selectedScenarioId}
        onBack={() => setScreen('character')}
        onStart={async (setup) => {
          const id = await game.startNewGame(setup);
          setSaveId(id);
          setScreen('hub');
        }}
      />
    );
  }

  if (screen === 'officer') {
    return (
      <OfficerSelectScreen
        scenarioId={selectedScenarioId}
        onBack={() => setScreen('character')}
        onStart={async (setup) => {
          const id = await game.startNewGame(setup);
          setSaveId(id);
          setScreen('hub');
        }}
      />
    );
  }

  if (screen === 'custom') {
    return (
      <CustomOpeningScreen
        scenarioId={selectedScenarioId}
        onBack={() => setScreen('character')}
        onStart={async (setup) => {
          const id = await game.startNewGame(setup);
          setSaveId(id);
          setScreen('hub');
        }}
      />
    );
  }

  if (screen === 'hub' || screen === 'prompt' || screen === 'variablePrompt' || screen === 'variables' || screen === 'memory' || screen === 'mapProbe' || screen === 'game') {
    if (saveId && (!game.ready || game.currentSaveId !== saveId)) {
      return <GameLoadingScreen />;
    }
    if (!saveId) {
      setScreen('menu');
      return null;
    }
    if (screen === 'hub') return <><PlaythroughHubScreen state={game.state} notice={entryNotice} onPlay={() => void dispatchEntryCommand('play.open')} onPrompt={() => void dispatchEntryCommand('prompt.open')} onMemory={() => void dispatchEntryCommand('memory.open')} onVariables={() => void dispatchEntryCommand('variables.open')} onMap={() => void dispatchEntryCommand('map.open')} onSettings={() => void dispatchEntryCommand('settings.open')} onHome={() => void dispatchEntryCommand('home.open')} />{advisorOrb}</>;
    if (screen === 'prompt') return <><PromptStudioScreen saveId={saveId} onBack={() => setScreen('hub')} />{advisorOrb}</>;
    if (screen === 'variablePrompt') return <><PromptStudioScreen saveId={saveId} initialTab="writebackPrompt" backLabel="返回变量系统" onBack={() => setScreen('variables')} />{advisorOrb}</>;
    if (screen === 'variables') return <><VariableStudioScreen saveId={saveId} state={game.state} onBack={() => setScreen('hub')} onPrompt={() => setScreen('variablePrompt')} />{advisorOrb}</>;
    if (screen === 'memory') return <><MemoryStudioScreen saveId={saveId} onBack={() => setScreen('hub')} />{advisorOrb}</>;
    if (screen === 'mapProbe') return <><Suspense fallback={<GameLoadingScreen />}><Map3DProbeScreen state={game.state} onBack={() => setScreen('hub')} /></Suspense>{advisorOrb}</>;
    return <><GameScreen
        game={game}
        onBack={() => setScreen('hub')}
        onSettings={() => openSettings('game')}
      />{advisorOrb}</>;
  }

  if (screen === 'load') {
    return (
      <SaveSelectScreen
        onBack={() => setScreen('menu')}
        onNewGame={() => setScreen('create')}
        onLoad={(id) => {
          setSaveId(id);
          setScreen('hub');
        }}
      />
    );
  }

  // 其他占位界面（退出）
  if (screen !== 'menu') {
    const labels: Record<Screen, string> = {
      menu: '', create: '创角界面', character: '扮演方式', lord: '选君主', officer: '选武将', custom: '自定义开局', hub: '周目中枢', prompt: '提示词', variablePrompt: '变量提示词', variables: '变量', memory: '记忆', mapProbe: '三城 3D 样板', game: '游戏', load: '读取存档', settings: '系统设置', exit: '退出游戏',
    };
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-san14-bg text-san14-text gap-6">
        <h1 className="text-3xl text-san14-gold tracking-widest" style={{ fontFamily: '"KaiTi","STKaiti","楷体",serif' }}>
          {labels[screen]}（待建）
        </h1>
        <button
          onClick={() => setScreen('menu')}
          className="px-5 py-2 border border-san14-gold/50 text-san14-gold rounded hover:bg-san14-gold/10 transition-colors"
        >
          ← 返回主菜单
        </button>
      </div>
    );
  }

  // 10 个灰尘粒子，位置/时延用 index 派生（不用 random，避免重渲染闪烁）
  const particles = Array.from({ length: 10 }, (_, i) => ({
    id: i,
    left: (i * 10 + 5) % 100,
    delay: (i * 1.7) % 12,
    duration: 14 + (i % 4) * 4,
    size: 2 + (i % 3),
  }));

  // 主菜单按钮（label=主标题，top/bottom=hover 抽屉副标题）
  const menuItems = [
    { label: '开始游戏', top: '新局', bottom: '创角开局', screen: 'create' as Screen },
    { label: '继续游戏', top: '读档', bottom: '续旅程', screen: 'load' as Screen },
    { label: '系统设置', top: '配置', bottom: '模型/显示', screen: 'settings' as Screen },
    { label: '退出', top: '离开', bottom: '返桌面', screen: 'exit' as Screen },
  ];

  return (
    <div className="min-h-screen w-full relative overflow-hidden">
      <style>{`
        @keyframes dust-fall {
          0% { transform: translateY(-10vh) translateX(0); opacity: 0; }
          10% { opacity: 0.5; }
          90% { opacity: 0.5; }
          100% { transform: translateY(110vh) translateX(30px); opacity: 0; }
        }
        @keyframes shine-sweep {
          0% { background-position: -160% 0; }
          55% { background-position: 160% 0; }
          100% { background-position: 160% 0; }
        }
        .shine-overlay {
          background: linear-gradient(105deg,
            transparent 38%,
            rgba(255, 248, 210, 0.85) 49%,
            rgba(255, 255, 255, 0.95) 50%,
            rgba(255, 248, 210, 0.85) 51%,
            transparent 62%);
          background-size: 250% 100%;
          -webkit-mask: url(${assetUrl('title.png')}) no-repeat center / contain;
          mask: url(${assetUrl('title.png')}) no-repeat center / contain;
          animation: shine-sweep 8s ease-in-out infinite;
          pointer-events: none;
        }
      `}</style>

      {/* 背景层：视频（自动循环播放，静音） */}
      <video
        className="absolute inset-0 w-full h-full object-cover"
        src={assetUrl('bg.mp4')}
        autoPlay
        loop
        muted
        playsInline
      />
      {/* 暗角遮罩 */}
      <div className="absolute inset-0 bg-black/30" />
      {/* 粒子层 */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {particles.map((p) => (
          <span
            key={p.id}
            className="absolute rounded-full bg-amber-100/40"
            style={{
              left: `${p.left}%`, top: 0, width: p.size, height: p.size,
              animation: `dust-fall ${p.duration}s linear infinite`,
              animationDelay: `${p.delay}s`,
            }}
          />
        ))}
      </div>

      {/* 标题图 + 双股剑 + 剑光 */}
      <div className="relative z-10 flex flex-col items-center pt-2 min-h-screen">
        <div className="relative inline-block">
          <div
            className="absolute left-1/2 -translate-x-1/2 -bottom-1 w-[85%] h-[55%] pointer-events-none"
            style={{
              background: 'radial-gradient(ellipse at top, rgba(245,210,126,0.5) 0%, rgba(245,210,126,0.15) 45%, transparent 75%)',
              filter: 'blur(14px)',
            }}
          />
          <img
            src={assetUrl('title.png')}
            alt="三国令"
            className="relative w-[42vw] max-w-[520px] block select-none"
            style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.85))' }}
            draggable={false}
          />
          <div className="absolute inset-0 shine-overlay" />
        </div>
        <img
          src={assetUrl('title-en.png')}
          alt="Edict of the Realm"
          className="w-[30vw] max-w-[380px] select-none -mt-1"
          style={{ filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.7))' }}
          draggable={false}
        />
      </div>

      {/* 主菜单按钮：左下角竖排（比之前靠右 left-16） */}
      <div className="absolute bottom-20 left-28 z-10 flex flex-col gap-8">
        {menuItems.map((item) => (
          <div key={item.label} className="btn-container">
            <div className="btn-drawer transition-top">{item.top}</div>
            <div className="btn-drawer transition-bottom">{item.bottom}</div>
            <button className="btn" onClick={() => item.screen === 'settings' ? openSettings('menu') : setScreen(item.screen)}>
              <span className="btn-text">{item.label}</span>
            </button>
            {[0, 1, 2, 3].map((i) => (
              <svg key={i} className="btn-corner" xmlns="http://www.w3.org/2000/svg" viewBox="-1 1 32 32">
                <path d={CORNER_PATH} />
              </svg>
            ))}
          </div>
        ))}
      </div>

      {/* 登录按钮：右下角 */}
      <div className="absolute bottom-20 right-8 z-10">
        <div aria-label="登录" tabIndex={0} role="button" className="user-profile">
          <div className="user-profile-inner">
            <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path d="m15.626 11.769a6 6 0 1 0 -7.252 0 9.008 9.008 0 0 0 -5.374 8.231 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 9.008 9.008 0 0 0 -5.374-8.231zm-7.626-4.769a4 4 0 1 1 4 4 4 4 0 0 1 -4-4zm10 14h-12a1 1 0 0 1 -1-1 7 7 0 0 1 14 0 1 1 0 0 1 -1 1z" />
            </svg>
            <p>登录</p>
          </div>
        </div>
        <p className="text-xs text-white/50 tracking-wider mt-2 text-center select-none" style={{ fontFamily: "'Cinzel', serif" }}>版本号：v1.0</p>
      </div>
    </div>
  );
}

function GameLoadingScreen() {
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-san14-ink text-san14-text">
      <img src={assetUrl('main-bg.png')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" draggable={false} />
      <div className="absolute inset-0 bg-[rgba(13,9,7,0.9)]" />
      <div role="status" className="relative flex flex-col items-center gap-4">
        <span className="size-10 animate-spin border-2 border-san14-gold-dim border-t-san14-gold motion-reduce:animate-none" />
        <p className="text-sm tracking-[0.18em] text-san14-gold-bright">正在载入周目</p>
      </div>
    </div>
  );
}

// ===== 系统设置界面 =====
// 左侧选项按钮：黑底金边 + 硬阴影（neo-brutalism），hover 右上移
function TabButton({ active, icon: Icon, label, onClick, style }: { active: boolean; icon: LucideIcon; label: string; onClick: () => void; style?: CSSProperties }) {
  return (
    <button
      onClick={onClick}
      style={style}
      className={
        'group w-56 aspect-[2/1] rounded-lg border-2 font-bold flex items-center justify-center gap-2 ' +
        'transition-all duration-300 hover:translate-x-[5px] hover:-translate-y-[5px] ' +
        (active
          ? 'bg-san14-ink border-san14-gold text-san14-gold-bright shadow-[-5px_5px_0_0_#c9a951]'
          : 'bg-san14-ink border-san14-gold-dim/60 text-san14-text-dim shadow-[-5px_5px_0_0_#6f5a2c] hover:border-san14-gold hover:text-san14-gold')
      }
    >
      <Icon className={'w-6 h-6 transition-colors ' + (active ? 'text-san14-gold-bright' : 'text-san14-text-dim group-hover:text-san14-gold')} />
      <span className={'text-xl tracking-wider transition-colors ' + (active ? 'text-san14-gold-bright' : 'text-san14-text-dim group-hover:text-san14-gold')}>{label}</span>
    </button>
  );
}

// 通用开关（复用）：绿色滑动开关，所有开启/关闭都用它
function Switch({ defaultChecked = false, checked, onChange }: { defaultChecked?: boolean; checked?: boolean; onChange?: (v: boolean) => void }) {
  const [internal, setInternal] = useState(defaultChecked);
  const on = checked ?? internal;
  const toggle = () => { const v = !on; if (checked === undefined) setInternal(v); onChange?.(v); };
  return (
    <label className="inline-block cursor-pointer relative align-middle" style={{ width: 51, height: 29 }}>
      <input type="checkbox" checked={on} onChange={toggle} className="hidden" />
      <span
        className="block rounded-full relative"
        style={{
          width: 51, height: 29, borderRadius: 100, padding: 1,
          transition: 'box-shadow 0.2s cubic-bezier(0.4,0,0.2,1)',
          boxShadow: on
            ? 'rgba(0,0,0,0.62) 0px 0px 5px inset, #d4c4a8 0px 0px 0px 2px inset, #d4c4a8 0px 0px 0px 24px inset, rgba(224,224,224,0.45) 0px 1px 0px 0px'
            : 'rgba(0,0,0,0.62) 0px 0px 5px inset, rgba(0,0,0,0.21) 0px 0px 0px 24px inset, #d4c4a8 0px 0px 0px 0px inset, rgba(224,224,224,0.45) 0px 1px 0px 0px',
        }}
      >
        <span
          className="absolute rounded-full"
          style={{
            top: 2.3, left: on ? 24 : 2, width: 26, height: 26, backgroundColor: '#e3e3e3',
            transition: 'left 300ms cubic-bezier(0.4,0,0.2,1), background-color 300ms cubic-bezier(0.4,0,0.2,1)',
          }}
        />
      </span>
    </label>
  );
}

// 设置分组：标题 + 内容（带顶分割线，首组无线）
function SettingGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-6 pt-4 border-t border-san14-gold-dim/20 first:border-t-0 first:pt-0">
      <div className="text-base text-[#2e2319] tracking-wider">{title}</div>
      {children}
    </div>
  );
}

// 字段：label 在上 + 控件在下
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-sm text-[#2e2319] mb-1.5">{label}</div>
      {children}
    </div>
  );
}

// 设置项（纵排）：标题在上 + 控件气泡框 + 描述在下（参考排版图：控件内凹气泡包裹）
function SettingItem({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[#2e2319] font-medium">{title}</div>
      <div className="bg-[rgba(30,22,16,0.6)] rounded-md px-4 py-3 border border-[#6f5a2c]/30 flex items-center">
        {children}
      </div>
      {desc && <p className="text-sm text-[#6b5d48] leading-relaxed">{desc}</p>}
    </div>
  );
}

// 通用按钮（复用）：灰色底 + 暗金边，section 内所有按钮都用它
function Btn({ children, onClick, className, disabled = false }: { children: ReactNode; onClick?: () => void; className?: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn('inline-flex items-center justify-center gap-1.5 bg-[#4a4540] border border-black/10 rounded text-white text-base font-semibold min-h-[3rem] px-6 py-2 shadow-sm transition-all duration-200 cursor-pointer select-none hover:border-black/15 hover:shadow-[0_4px_12px_rgba(0,0,0,0.1)] hover:-translate-y-px active:bg-[#3a3530] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0', className)}>
      {children}
    </button>
  );
}

// 加号按钮（plusButton 转 Tailwind，贴主题金）
function AddButton({ onClick, label = '新增' }: { onClick?: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className="relative flex items-center justify-center border border-[#c9a951] bg-[#1a1410] w-10 h-10 overflow-hidden group cursor-pointer">
      <span className="absolute top-0 right-0 transition-all duration-200" style={{ borderStyle: 'solid', borderWidth: '0 0.9rem 0.9rem 0', borderColor: 'transparent #c9a951 transparent transparent' }} />
      <svg className="w-7 h-7 fill-[#c9a951] group-hover:fill-[#1a1410] group-hover:rotate-180 transition-all duration-200 z-10" viewBox="0 0 30 30">
        <path d="M13.75 23.75V16.25H6.25V13.75H13.75V6.25H16.25V13.75H23.75V16.25H16.25V23.75H13.75Z" />
      </svg>
    </button>
  );
}

// 导入按钮（下载图标，贴主题）
function ImportButton({ onClick }: { onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-2 px-4 py-2 border border-[#6f5a2c]/40 bg-[#4a4540] rounded text-white text-sm font-medium hover:border-[#c9a951] hover:-translate-y-1 hover:shadow-[0_4px_12px_rgba(0,0,0,0.2)] active:translate-y-0 active:shadow-none transition-all">
      <svg viewBox="0 0 256 256" className="w-4 h-4 fill-current" xmlns="http://www.w3.org/2000/svg">
        <path d="M74.34 85.66a8 8 0 0 1 11.32-11.32L120 108.69V24a8 8 0 0 1 16 0v84.69l34.34-34.35a8 8 0 0 1 11.32 11.32l-48 48a8 8 0 0 1-11.32 0ZM240 136v64a16 16 0 0 1-16 16H32a16 16 0 0 1-16-16v-64a16 16 0 0 1 16-16h52.4a4 4 0 0 1 2.83 1.17L111 145a24 24 0 0 0 34 0l23.8-23.8a4 4 0 0 1 2.8-1.2H224a16 16 0 0 1 16 16m-40 32a12 12 0 1 0-12 12a12 12 0 0 0 12-12" />
      </svg>
      导入
    </button>
  );
}

// 世界书卡片（3:2 块：名字 + 启用开关 + 导出 + 删除）
function WorldbookCard({ name, enabled, constant, exportable, itemType = 'entry', selected, keywords, onSelect, onToggle, onExportToggle, onDelete }: { name: string; enabled: boolean; constant: boolean; exportable?: boolean; itemType?: 'book' | 'entry'; selected: boolean; keywords: number; onSelect: () => void; onToggle: () => void; onExportToggle?: () => void; onDelete: () => void }) {
  return (
    <div className={cn('min-h-28 bg-[rgba(30,22,16,0.6)] rounded-md border p-3 flex flex-col justify-between transition-colors', selected ? 'border-[#c9a951]' : 'border-[#6f5a2c]/30')}>
      <button onClick={onSelect} className="text-left min-w-0">
        <div className="text-white text-base font-medium truncate">{name}</div>
        <div className="mt-1 text-xs text-white/45">{itemType === 'book' ? (constant ? '内置世界书' : `${keywords} 个条目`) : (constant ? '常驻条目' : `${keywords} 个关键词`)}</div>
      </button>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3"><Switch checked={enabled} onChange={onToggle} />{onExportToggle && <label className="flex items-center gap-1 text-xs text-white/60"><Switch checked={exportable ?? true} onChange={onExportToggle} />导出</label>}</div>
        {!constant && <button type="button" onClick={onDelete} className="text-white/60 hover:text-[#c84432] transition-colors" title={itemType === 'book' ? '删除世界书' : '删除条目'} aria-label={`删除${name}`}><Trash2 className="w-4 h-4" /></button>}
      </div>
    </div>
  );
}

function LoreEntryEditor({ entry, onChange }: { entry: LoreEntry; onChange: (patch: Partial<LoreEntry>) => void }) {
  return (
    <div className="border-x border-b border-[#c9a951]/50 bg-[#17151c]/80 px-4 py-5 sm:px-6">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
        <Field label="条目名称">
          <input value={entry.name} onChange={(event) => onChange({ name: event.target.value })} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-[#c9a951]" />
        </Field>
        <Field label="优先级">
          <input type="number" value={entry.priority} onChange={(event) => onChange({ priority: Number(event.target.value) })} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-[#c9a951]" />
        </Field>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="主要关键词（逗号或换行分隔）">
          <input value={entry.keywords.join('，')} disabled={entry.constant} onChange={(event) => onChange({ keywords: event.target.value.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean) })} placeholder={entry.constant ? '常驻条目无需关键词' : '例如：洛阳，雒阳，朝廷'} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-[#c9a951] disabled:opacity-50" />
        </Field>
        <div>
          <div className="text-sm text-white/60 mb-1.5">逻辑与高级设置</div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded border border-white/10 bg-[#0d0c12] px-3 py-2.5 text-sm text-white/75">
            <label className="flex items-center gap-2"><Switch checked={entry.enabled} onChange={(enabled) => onChange({ enabled })} />启用</label>
            <label className="flex items-center gap-2"><Switch checked={entry.constant} onChange={(constant) => onChange({ constant })} />常驻</label>
            <select value={entry.logic ?? 'any'} disabled={entry.constant} onChange={(event) => onChange({ logic: event.target.value as 'any' | 'all' })} className="min-h-9 bg-[#211d26] border border-white/10 rounded px-2 text-white disabled:opacity-50"><option value="any">命中任一</option><option value="all">命中全部</option></select>
          </div>
        </div>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Field label="条目类型">
          <select value={entry.kind ?? 'custom'} onChange={(event) => onChange({ kind: event.target.value as LoreEntry['kind'] })} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-[#c9a951]">
            <option value="world_rules">世界规则</option><option value="character">人物</option><option value="location">地点</option><option value="topic">主题</option><option value="system">系统</option><option value="custom">自定义</option>
          </select>
        </Field>
        <Field label="内容模式">
          <select value={entry.contentMode ?? 'all'} onChange={(event) => onChange({ contentMode: event.target.value as LoreEntry['contentMode'] })} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-[#c9a951]">
            <option value="all">全部模式</option><option value="safe">安全模式</option><option value="adult">成人模式</option>
          </select>
        </Field>
        <Field label="注入目标">
          <select value={entry.injectionTarget ?? 'all'} onChange={(event) => onChange({ injectionTarget: event.target.value as LoreEntry['injectionTarget'] })} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white outline-none focus:border-[#c9a951]">
            <option value="all">全部叙事链</option><option value="narrative">叙事 Prompt</option><option value="writeback">变量回写</option>
          </select>
        </Field>
      </div>
      <Field label="来源与边界说明">
        <input value={(entry.safetyNotes ?? []).join('；')} onChange={(event) => onChange({ safetyNotes: event.target.value.split(/[;；\n]/).map((item) => item.trim()).filter(Boolean) })} placeholder="可选：来源、成人内容边界、审核备注" className="mt-4 w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white placeholder:text-white/35 outline-none focus:border-[#c9a951]" />
      </Field>
      <Field label="注入正文">
        <textarea value={entry.content} onChange={(event) => onChange({ content: event.target.value })} rows={7} className="mt-4 w-full resize-y bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white leading-7 outline-none focus:border-[#c9a951]" />
      </Field>
      <p className="mt-2 text-xs text-white/35">稳定 ID：{entry.id} · {entry.content.length} 字符{entry.sourceFile ? ` · 来源：${entry.sourceFile}` : ''}</p>
      {entry.sourceContent && <details className="mt-3 rounded border border-white/10 bg-black/10 px-3 py-2 text-xs text-white/50">
        <summary className="cursor-pointer text-[#6f5a2c]">查看原始控制器来源（独立端不执行）</summary>
        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono leading-5">{entry.sourceContent}</pre>
      </details>}
    </div>
  );
}

// 滑块：金色轨道 + 数值显示
function RangeBar({ defaultValue = 100, value, min = 0, max = 100, step = 1, suffix = '', onChange }: { defaultValue?: number; value?: number; min?: number; max?: number; step?: number; suffix?: string; onChange?: (v: number) => void }) {
  const [internal, setInternal] = useState(defaultValue);
  const val = value ?? internal;
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => { const v = Number(e.target.value); if (value === undefined) setInternal(v); onChange?.(v); }}
        className="flex-1"
      />
      <span className="font-mono text-base text-[#2e2319] w-12 text-right">{val}{suffix}</span>
    </div>
  );
}

// 系统设置：左竖排可滚动选项 + 右米黄半透明大框（参考真三国无双7三段式排版，配色走暗金+米黄）
function SettingsScreen({
  tab,
  onTab,
  bgmAllowed,
  onBack,
}: {
  tab: SettingsTabId;
  onTab: (id: SettingsTabId) => void;
  bgmAllowed: boolean;
  onBack: () => void;
}) {
  // Esc 键返回主菜单（C6 §11.4 无障碍）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  // ===== wheel picker 滚轮选择器 =====
  const navRef = useRef<HTMLDivElement>(null);
  const len = SETTINGS_TABS.length;
  const activeIndex = SETTINGS_TABS.findIndex((t) => t.id === tab);

  // 尺寸常量：按钮高 112 + gap 12 = 步进 124；nav 高 420 显示 3 完整 + 上下半露
  const BUTTON_H = 112;
  const GAP = 12;
  const STEP = BUTTON_H + GAP;
  const NAV_H = 420;
  const CENTER = (NAV_H - BUTTON_H) / 2;

  // 列表总高（clamp 用）
  const LIST_H = len * STEP - GAP;
  // 上下各留 24px，让首尾按钮的 hover 动画和硬阴影不被 nav 裁掉
  const PAD = 24;
  // active 居中，首尾贴边但不顶满（clamp 在 [NAV_H-LIST_H-PAD, PAD] 之间）
  const translateY = Math.min(Math.max(CENTER - activeIndex * STEP, NAV_H - LIST_H - PAD), PAD);

  // 不循环：到头停，箭头边界禁用
  const atStart = activeIndex === 0;
  const atEnd = activeIndex === len - 1;

  const goPrev = () => { if (!atStart) onTab(SETTINGS_TABS[activeIndex - 1].id); };
  const goNext = () => { if (!atEnd) onTab(SETTINGS_TABS[activeIndex + 1].id); };

  // 滚轮切换（节流 150ms；到头不循环；passive:false 才能 preventDefault 阻止页面滚）
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) < 15) return;
      const now = e.timeStamp;
      if (now - last < 150) return;
      last = now;
      const cur = SETTINGS_TABS.findIndex((t) => t.id === tab);
      if (e.deltaY > 0) {
        if (cur < len - 1) onTab(SETTINGS_TABS[cur + 1].id);
      } else {
        if (cur > 0) onTab(SETTINGS_TABS[cur - 1].id);
      }
    };
    nav.addEventListener('wheel', onWheel, { passive: false });
    return () => nav.removeEventListener('wheel', onWheel);
  }, [tab, onTab, len]);

  const current = SETTINGS_TABS.find((t) => t.id === tab);

  // API 密钥显隐
  const [showKey, setShowKey] = useState(false);
  const [settings, setSettings] = useState<SettingsProfile>(defaultSettingsProfile);
  const [settingsReady, setSettingsReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState('正在读取本地配置');
  const [connectionStatus, setConnectionStatus] = useState('');
  const [testingConnection, setTestingConnection] = useState(false);
  const gateway = useMemo(() => new BrowserModelGateway(), []);

  const { display, audio } = settings;

  const [loreProfile, setLoreProfile] = useState<LoreProfile>(defaultLoreProfile);
  const [loreReady, setLoreReady] = useState(false);
  const [loreStatus, setLoreStatus] = useState('正在读取世界书');
  const [worldbookView, setWorldbookView] = useState<'books' | 'entries' | 'entry-detail'>('books');
  const [activeWorldbookId, setActiveWorldbookId] = useState(defaultLoreProfile().worldbooks[0]?.id ?? '');
  const [activeLoreId, setActiveLoreId] = useState('');
  const loreImportRef = useRef<HTMLInputElement>(null);
  const activeWorldbook = loreProfile.worldbooks.find((book) => book.id === activeWorldbookId);

  // 预设列表（采样参数 + Prompt 装配，初始一个默认预设）
  const [presets, setPresets] = useState<PresetItem[]>([
    {
      id: 'ps1', name: '默认预设',
      temperature: 1, topP: 1, contextSize: 128000, maxTokens: 8000,
      prompts: [
        { id: 'sys', name: '系统契约', role: 'system', enabled: true, position: '相对' },
        { id: 'char', name: '角色描述', role: 'system', enabled: true, position: '标记' },
        { id: 'world', name: '世界观', role: 'system', enabled: true, position: '相对' },
        { id: 'state', name: '状态投影', role: 'system', enabled: true, position: '相对' },
        { id: 'hist', name: '聊天历史', role: 'system', enabled: true, position: '标记' },
      ],
    },
  ]);
  const activePresetId = settings.selection.activePresetId;
  const setActivePresetId = (value: string) => setSettings((current) => ({ ...current, selection: { ...current.selection, activePresetId: value } }));
  const activePreset = presets.find((p) => p.id === activePresetId);

  const updatePresetField = (field: 'temperature' | 'topP' | 'contextSize' | 'maxTokens', value: number) => {
    setPresets((prev) => prev.map((p) => (p.id === activePresetId ? { ...p, [field]: value } : p)));
  };
  const togglePrompt = (pid: string) => {
    setPresets((prev) => prev.map((p) => (p.id === activePresetId ? { ...p, prompts: p.prompts.map((pp) => (pp.id === pid ? { ...pp, enabled: !pp.enabled } : pp)) } : p)));
  };

  // 文生图：引擎 + 出图方式（卡片单选）
  const [imgEngine, setImgEngine] = useState('其他');
  const [outMode, setOutMode] = useState('seq');

  // ===== API 服务商多配置管理（master-detail：左列表选中，右框编辑）=====
  const [providers, setProviders] = useState<ProviderItem[]>([
    { id: 'p1', name: '通用 OpenAI 兼容', provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o', stream: true, webSearch: false, contextSize: 128000, maxTokens: 8000, temperature: 1, topP: 1 },
  ]);
  const activeId = settings.selection.activeProviderId;
  const setActiveId = (value: string) => setSettings((current) => ({ ...current, selection: { ...current.selection, activeProviderId: value } }));
  const [showAddModal, setShowAddModal] = useState(false);

  const activeProvider = providers.find((p) => p.id === activeId);

  const updateField = (field: keyof ProviderItem, value: string | number | boolean) => {
    setProviders((prev) => prev.map((p) => (p.id === activeId ? { ...p, [field]: value } : p)));
  };

  useEffect(() => {
    void Promise.all([loadSettings(), dbGetAll<ApiConfig>('apiConfigs'), loadLoreProfile()]).then(([storedSettings, storedProviders, storedLore]) => {
      setSettings(storedSettings);
      if (storedProviders.length) {
        setProviders(storedProviders.map((provider) => ({
          ...provider,
          stream: provider.stream !== false,
          webSearch: provider.webSearch === true,
          contextSize: provider.contextSize ?? 128000,
          maxTokens: provider.maxOutputTokens ?? 8000,
          temperature: provider.temperature ?? 1,
          topP: provider.topP ?? 1,
        })));
        if (!storedProviders.some((provider) => provider.id === storedSettings.selection.activeProviderId)) {
          setSettings((current) => ({ ...current, selection: { ...current.selection, activeProviderId: storedProviders[0].id } }));
        }
      }
      setLoreProfile(storedLore);
      setActiveWorldbookId(storedLore.activeWorldbookId || storedLore.worldbooks[0]?.id || '');
      setActiveLoreId('');
      setWorldbookView('books');
      setLoreReady(true);
      setLoreStatus('世界书已从本机恢复');
      setSettingsReady(true);
      setSaveStatus('配置已从本机恢复');
    }).catch((error: unknown) => {
      setSettingsReady(true);
      setLoreReady(true);
      setSaveStatus(error instanceof Error ? `读取失败：${error.message}` : '读取失败，已使用默认值');
      setLoreStatus('世界书读取失败，已使用默认内容');
    });
  }, []);

  useEffect(() => {
    if (!settingsReady) return;
    const timer = window.setTimeout(() => {
      setSaveStatus('正在保存');
      void Promise.all([
        saveSettings(settings),
        ...providers.map((provider) => dbPut('apiConfigs', {
          id: provider.id,
          name: provider.name,
          provider: provider.provider,
          baseUrl: provider.baseUrl,
          apiKey: provider.apiKey,
          model: provider.model,
          temperature: provider.temperature,
          maxOutputTokens: provider.maxTokens,
          stream: provider.stream,
          webSearch: provider.webSearch,
          contextSize: provider.contextSize,
          topP: provider.topP,
        } satisfies ApiConfig)),
      ]).then(() => setSaveStatus('已自动保存到本机')).catch((error: unknown) => {
        setSaveStatus(error instanceof Error ? `保存失败：${error.message}` : '保存失败');
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [providers, settings, settingsReady]);

  useEffect(() => {
    if (!loreReady) return;
    const timer = window.setTimeout(() => {
      setLoreStatus('正在保存世界书');
      void saveLoreProfile(loreProfile)
        .then(() => setLoreStatus('世界书已自动保存'))
        .catch((error: unknown) => setLoreStatus(error instanceof Error ? `世界书保存失败：${error.message}` : '世界书保存失败'));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [loreProfile, loreReady]);

  useEffect(() => {
    if (!settingsReady) return;
    const root = document.documentElement;
    root.dataset.gameTheme = display.theme;
    root.style.setProperty('--game-font-scale', `${display.gameFontScale}%`);
    root.style.setProperty('--system-font-scale', `${display.systemFontScale}%`);
    root.style.setProperty('--game-font-family', display.gameFont);
    const bgm = document.getElementById('bgm') as HTMLAudioElement | null;
    if (bgm) {
      bgm.volume = audio.bgmVolume / 100;
      bgm.muted = !audio.bgmEnabled;
      if (bgmAllowed && audio.bgmEnabled) void bgm.play().catch(() => {});
      else bgm.pause();
    }
  }, [audio, display, settingsReady, bgmAllowed]);

  const addProvider = (preset: typeof PROVIDER_PRESETS[number]) => {
    const id = 'p_' + Date.now();
    const newItem: ProviderItem = {
      id, name: preset.name, provider: preset.type, baseUrl: preset.baseUrl, apiKey: '', model: preset.model,
      stream: true, webSearch: false, contextSize: 128000, maxTokens: 8000, temperature: 1, topP: 1,
    };
    setProviders((prev) => [...prev, newItem]);
    setActiveId(id);
    setShowAddModal(false);
  };

  const removeProvider = (id: string) => {
    if (providers.length <= 1) return;
    const next = providers.filter((p) => p.id !== id);
    setProviders(next);
    if (id === activeId) setActiveId(next[0].id);
    void dbDelete('apiConfigs', id).catch(() => setSaveStatus('删除服务商失败，请重试'));
  };

  const providerConfig = (provider: ProviderItem): ApiConfig => ({
    id: provider.id, name: provider.name, provider: provider.provider, baseUrl: provider.baseUrl,
    apiKey: provider.apiKey, model: provider.model, temperature: provider.temperature,
    maxOutputTokens: provider.maxTokens, stream: provider.stream, webSearch: provider.webSearch,
    contextSize: provider.contextSize, topP: provider.topP,
  });

  const fetchModels = async () => {
    if (!activeProvider) return;
    setConnectionStatus('正在获取模型列表…');
    try {
      const models = await gateway.fetchModelList(providerConfig(activeProvider));
      if (!models.length) throw new Error('服务商未返回可用模型');
      if (!models.includes(activeProvider.model)) updateField('model', models[0]);
      setConnectionStatus(`已获取 ${models.length} 个模型，当前使用 ${models.includes(activeProvider.model) ? activeProvider.model : models[0]}`);
    } catch (error) {
      setConnectionStatus(error instanceof Error ? `获取失败：${error.message}` : '获取模型失败');
    }
  };

  const testConnection = async () => {
    if (!activeProvider || testingConnection) return;
    setTestingConnection(true);
    setConnectionStatus('正在验证模型连接…');
    try {
      const result = await gateway.generate({
        config: providerConfig(activeProvider),
        messages: [{ role: 'user', content: '仅回复 OK' }],
        temperature: 0,
        maxOutputTokens: 4,
        timeoutMs: 15000,
      });
      setConnectionStatus(`连接成功 · ${result.model}`);
    } catch (error) {
      setConnectionStatus(error instanceof Error ? `连接失败：${error.message}` : '连接失败');
    } finally {
      setTestingConnection(false);
    }
  };

  const updateWorldbook = (id: string, patch: Partial<LoreBook>) => {
    setLoreProfile((current) => ({ ...current, worldbooks: current.worldbooks.map((book) => book.id === id ? { ...book, ...patch } : book) }));
  };

  const addWorldbook = () => {
    const id = `worldbook-${Date.now()}`;
    const book: LoreBook = { id, name: '新世界书', description: '', enabled: true, exportable: true, builtIn: false, entries: [] };
    setLoreProfile((current) => ({ ...current, worldbooks: [...current.worldbooks, book], activeWorldbookId: id }));
    setActiveWorldbookId(id);
    setActiveLoreId('');
    setWorldbookView('entries');
  };

  const deleteWorldbook = (id: string) => {
    const book = loreProfile.worldbooks.find((item) => item.id === id);
    if (!book || book.builtIn || loreProfile.worldbooks.length <= 1) return;
    const worldbooks = loreProfile.worldbooks.filter((item) => item.id !== id);
    const next = worldbooks[0];
    setLoreProfile((current) => ({ ...current, worldbooks, activeWorldbookId: next.id }));
    setActiveWorldbookId(next.id);
    setActiveLoreId('');
    setWorldbookView('books');
  };

  const addLoreEntry = () => {
    if (!activeWorldbook) return;
    const id = `lore-${Date.now()}`;
    const entry: LoreEntry = { id, name: '新世界书条目', enabled: true, constant: false, logic: 'any', keywords: [], content: '', priority: 100, kind: 'custom', contentMode: 'all', injectionTarget: 'all', source: 'user', safetyNotes: [] };
    setLoreProfile((current) => ({ ...current, worldbooks: current.worldbooks.map((book) => book.id === activeWorldbook.id ? { ...book, entries: [...book.entries, entry] } : book) }));
    setActiveLoreId(id);
    setWorldbookView('entries');
  };

  const updateLoreEntry = (id: string, patch: Partial<LoreEntry>) => {
    if (!activeWorldbook) return;
    setLoreProfile((current) => ({ ...current, worldbooks: current.worldbooks.map((book) => book.id === activeWorldbook.id ? { ...book, entries: book.entries.map((entry) => entry.id === id ? { ...entry, ...patch } : entry) } : book) }));
  };

  const deleteLoreEntry = (id: string) => {
    if (!activeWorldbook) return;
    setLoreProfile((current) => {
      const worldbooks = current.worldbooks.map((book) => book.id === activeWorldbook.id ? { ...book, entries: book.entries.filter((entry) => entry.id !== id) } : book);
      if (id === activeLoreId) setActiveLoreId('');
      return { ...current, worldbooks };
    });
  };

  const downloadLore = (book?: LoreBook) => {
    if (book && !book.exportable) {
      setLoreStatus('该世界书未开启导出');
      return;
    }
    const exportBooks = book ? [book] : loreProfile.worldbooks.filter((item) => item.exportable);
    if (exportBooks.length === 0) {
      setLoreStatus('没有开启导出的世界书');
      return;
    }
    const exportValue = { ...loreProfile, worldbooks: exportBooks, activeWorldbookId: exportBooks[0].id };
    const url = URL.createObjectURL(new Blob([exportLoreProfile(exportValue)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = book ? `${book.name || 'worldbook'}.json` : 'sgk-lorebook.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setLoreStatus('世界书已导出');
  };

  const importLore = async (file: File) => {
    try {
      const imported = normalizeLoreProfile(JSON.parse(await file.text()));
      setLoreProfile(imported);
      setActiveWorldbookId(imported.worldbooks[0]?.id ?? '');
      setActiveLoreId('');
      setWorldbookView('books');
      setLoreStatus(`已导入 ${imported.worldbooks.length} 本世界书`);
    } catch (error) {
      setLoreStatus(error instanceof Error ? `导入失败：${error.message}` : '导入失败：文件不是有效 JSON');
    }
  };

  return (
    <div className={cn('settings-screen-root min-h-dvh relative overflow-hidden', tab === 'worldbook' && 'settings-worldbook-mode')} style={{ fontFamily: '"Microsoft YaHei", "微软雅黑", sans-serif' }}>
      {/* 背景图虚化 + 降亮 */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: `url(${assetUrl('main-bg.png')})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'blur(14px) brightness(0.5)',
          transform: 'scale(1.05)',
        }}
      />
      {/* 径向暗角 */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(ellipse at center, rgba(12,12,18,0.15) 0%, rgba(10,10,15,0.55) 50%, rgba(5,5,8,0.88) 90%)' }}
      />

      {/* 内容层：三段式（顶标题 + 中左右双栏 + 底按键提示） */}
      <div className="settings-screen-shell relative z-10 min-h-dvh flex flex-col px-10 py-8 select-none">
        {/* 顶部标题栏 */}
        <header className="relative pb-4 mb-6 shrink-0">
          <div className="flex items-baseline gap-4">
            <h1 className="text-3xl text-san14-gold tracking-[0.3em]">系统设置</h1>
            <span className="text-sm text-san14-gold-dim tracking-[0.4em]" style={{ fontFamily: "'Cinzel', serif" }}>SETTINGS</span>
          </div>
          {/* 底部贯穿分割线：左亮右隐 */}
          <div className="absolute bottom-0 left-0 w-full h-px bg-gradient-to-r from-san14-gold via-san14-gold/40 to-transparent" />
        </header>

        {/* 中间左右双栏 3:7 */}
        <main className="settings-screen-main flex-1 flex gap-8 min-h-0">
          {/* 左侧：滚轮选择器（wheel picker），上下箭头 + 滚轮 + 点击三种切换 */}
          <div className="settings-screen-nav w-[30%] flex flex-col items-center justify-center gap-6">
            <button
              onClick={goPrev}
              disabled={atStart}
              aria-label="上一个"
              className="p-2 rounded-full border border-san14-gold/40 text-san14-gold/60 hover:border-san14-gold hover:text-san14-gold-bright hover:shadow-gold transition-all disabled:opacity-25 disabled:pointer-events-none"
            >
              <ChevronUp className="w-6 h-6" />
            </button>
            <nav
              ref={navRef}
              className="w-full overflow-hidden"
              style={{ height: NAV_H }}
            >
              <div
                className="flex flex-col items-center gap-3 transition-transform duration-300 ease-out"
                style={{ transform: `translateY(${translateY}px)` }}
              >
                {SETTINGS_TABS.map((t) => (
                  <TabButton
                    key={t.id}
                    label={t.label}
                    icon={t.icon}
                    active={t.id === tab}
                    onClick={() => onTab(t.id)}
                  />
                ))}
              </div>
            </nav>
            <button
              onClick={goNext}
              disabled={atEnd}
              aria-label="下一个"
              className="p-2 rounded-full border border-san14-gold/40 text-san14-gold/60 hover:border-san14-gold hover:text-san14-gold-bright hover:shadow-gold transition-all disabled:opacity-25 disabled:pointer-events-none"
            >
              <ChevronDown className="w-6 h-6" />
            </button>
          </div>

          {/* 中间服务商列表（仅 API tab 显示，Form 模板：暗金面板 + 圆角） */}
          {tab === 'api' && (
            <div className="w-[22%] flex flex-col bg-san14-panel rounded-lg p-3 shadow-sm border border-san14-gold-dim/20">
              <div className="flex items-center justify-between pb-2 border-b border-san14-gold-dim/20">
                <span className="text-base text-san14-gold tracking-wider">服务商</span>
                <button onClick={() => setShowAddModal(true)} className="text-sm px-2 py-1 border border-san14-gold-dim/50 text-san14-gold rounded hover:border-san14-gold hover:text-san14-gold-bright transition-colors">+ 添加</button>
              </div>
              <div className="flex-1 overflow-y-auto pt-2 space-y-1">
                {providers.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => setActiveId(p.id)}
                    className={'group relative flex items-center gap-2 p-2 rounded-md cursor-pointer border transition-colors ' + (p.id === activeId ? 'bg-san14-gold/10 border-san14-gold/50' : 'border-transparent hover:bg-san14-panel2/60')}
                  >
                    <span className={'w-2 h-2 rounded-full shrink-0 ' + (p.apiKey ? 'bg-san14-jade' : 'bg-san14-text-faint')} />
                    <div className="flex-1 min-w-0">
                      <div className={'text-base truncate ' + (p.id === activeId ? 'text-san14-gold-bright' : 'text-san14-text-dim')}>{p.name}</div>
                      <div className="text-xs text-san14-text-faint truncate">{p.apiKey ? '已配置' : '未配置'}</div>
                    </div>
                    {providers.length > 1 && (
                      <button onClick={(e) => { e.stopPropagation(); removeProvider(p.id); }} className="opacity-0 group-hover:opacity-100 text-san14-text-faint hover:text-san14-accent-bright transition-opacity">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 右侧大框（Form 模板：暗金面板 + 圆角 + 阴影） */}
          <section
            className={cn('settings-screen-panel relative bg-[#e0d4bc] rounded-lg shadow-sm border border-[#c9a951]/40 overflow-y-auto text-[#2e2319]', tab === 'api' || tab === 'worldbook' ? 'flex-1' : 'w-[38%]', tab === 'worldbook' && 'settings-worldbook-panel')}
          >
            <div className="p-6">
              {/* 当前分类标题 */}
              <div className="flex items-baseline gap-3 mb-6">
                <h2 className="text-2xl text-[#2e2319] tracking-wider">{current?.label}</h2>
                <span className="text-sm text-[#6b5d48] tracking-widest">CONSTRUCTING</span>
              </div>

              {/* 各 tab 内容：显示页放真实样例，其余占位 */}
              {tab === 'display' ? (
                <div className="space-y-8">
                  {/* 全局 */}
                  <SettingGroup title="全局">
                    <SettingItem title="全屏模式" desc="游戏全屏显示">
                      <div className="flex justify-end w-full">
                        <Switch checked={display.fullscreen} onChange={(fullscreen) => {
                          setSettings((current) => ({ ...current, display: { ...current.display, fullscreen } }));
                          if (fullscreen) void document.documentElement.requestFullscreen?.().catch(() => setSaveStatus('浏览器拒绝进入全屏'));
                          else if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => setSaveStatus('退出全屏失败'));
                        }} />
                      </div>
                    </SettingItem>
                  </SettingGroup>

                  {/* 游玩页面（不影响设置页） */}
                  <SettingGroup title="游玩页面">
                    <SettingItem title="正文字体大小" desc="游玩时对话与正文字号">
                      <RangeBar value={display.gameFontScale} min={80} max={160} suffix="%" onChange={(gameFontScale) => setSettings((current) => ({ ...current, display: { ...current.display, gameFontScale } }))} />
                    </SettingItem>
                    <SettingItem title="字体设置" desc="游玩页正文字体，一键切换">
                      <div className="flex gap-2 w-full">
                        {['宋体', '黑体', '楷体', '微软雅黑'].map((f) => (
                          <Btn
                            key={f}
                            onClick={() => setSettings((current) => ({ ...current, display: { ...current.display, gameFont: f as SettingsProfile['display']['gameFont'] } }))}
                            className={'flex-1 ' + (display.gameFont === f ? 'bg-[#c9a951]/15 border-[#c9a951]' : '')}
                          >
                            {f}
                          </Btn>
                        ))}
                      </div>
                    </SettingItem>
                    <SettingItem title="主题" desc="游玩页亮色 / 暗色">
                      <div className="grid grid-cols-2 gap-3 w-full">
                        <Btn onClick={() => setSettings((current) => ({ ...current, display: { ...current.display, theme: 'light' } }))} className={display.theme === 'light' ? 'bg-san14-gold/10 border-san14-gold' : ''}>亮色</Btn>
                        <Btn onClick={() => setSettings((current) => ({ ...current, display: { ...current.display, theme: 'dark' } }))} className={display.theme === 'dark' ? 'bg-san14-gold/10 border-san14-gold' : ''}>暗色</Btn>
                      </div>
                    </SettingItem>
                  </SettingGroup>

                  {/* 系统 */}
                  <SettingGroup title="系统">
                    <SettingItem title="系统字体大小" desc="设置与系统界面字号">
                      <RangeBar value={display.systemFontScale} min={80} max={140} suffix="%" onChange={(systemFontScale) => setSettings((current) => ({ ...current, display: { ...current.display, systemFontScale } }))} />
                    </SettingItem>
                  </SettingGroup>
                </div>
              ) : tab === 'audio' ? (
                <div className="space-y-8">
                  <SettingGroup title="背景音乐">
                    <SettingItem title="开启" desc="游戏背景音乐">
                      <div className="flex justify-end w-full">
                        <Switch checked={audio.bgmEnabled} onChange={(bgmEnabled) => setSettings((current) => ({ ...current, audio: { ...current.audio, bgmEnabled } }))} />
                      </div>
                    </SettingItem>
                    <SettingItem title="音量" desc="背景音乐音量">
                      <RangeBar value={audio.bgmVolume} min={0} max={100} suffix="%" onChange={(bgmVolume) => setSettings((current) => ({ ...current, audio: { ...current.audio, bgmVolume } }))} />
                    </SettingItem>
                  </SettingGroup>
                  <SettingGroup title="按键音效">
                    <SettingItem title="开启" desc="按键交互音效">
                      <div className="flex justify-end w-full">
                        <Switch checked={audio.uiSoundEnabled} onChange={(uiSoundEnabled) => setSettings((current) => ({ ...current, audio: { ...current.audio, uiSoundEnabled } }))} />
                      </div>
                    </SettingItem>
                    <SettingItem title="音量" desc="按键音效音量">
                      <RangeBar value={audio.uiSoundVolume} min={0} max={100} suffix="%" onChange={(uiSoundVolume) => setSettings((current) => ({ ...current, audio: { ...current.audio, uiSoundVolume } }))} />
                    </SettingItem>
                  </SettingGroup>
                </div>
              ) : tab === 'api' ? (
                <div className="space-y-5">
                  {/* 连接设置（绑当前选中服务商 activeProvider） */}
                  <SettingGroup title="连接设置">
                    <Field label="API 端点（Base URL）">
                      <input type="text" value={activeProvider?.baseUrl ?? ''} onChange={(e) => updateField('baseUrl', e.target.value)} className="w-full bg-[#4a4540] border border-san14-gold-dim/40 rounded px-3 py-2 text-base text-white outline-none focus:border-san14-gold transition-colors" />
                    </Field>
                    <Field label="API 密钥">
                      <div className="relative">
                        <input type={showKey ? 'text' : 'password'} value={activeProvider?.apiKey ?? ''} onChange={(e) => updateField('apiKey', e.target.value)} placeholder="sk-..." className="w-full bg-[#4a4540] border border-san14-gold-dim/40 rounded px-3 py-2 text-base text-white outline-none focus:border-san14-gold transition-colors pr-10" />
                        <button onClick={() => setShowKey(!showKey)} className="absolute right-3 top-1/2 -translate-y-1/2 text-san14-text-faint hover:text-san14-gold transition-colors">
                          {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </Field>
                  </SettingGroup>

                  {/* 模型设置 */}
                  <SettingGroup title="模型设置">
                    <Field label="模型名称">
                      <div className="flex gap-2">
                        <input type="text" value={activeProvider?.model ?? ''} onChange={(e) => updateField('model', e.target.value)} className="flex-1 bg-[#4a4540] border border-san14-gold-dim/40 rounded px-3 py-2 text-base text-white outline-none focus:border-san14-gold transition-colors" />
                        <Btn onClick={() => void fetchModels()}>
                          <RefreshCw className="w-3.5 h-3.5" /> 获取
                        </Btn>
                      </div>
                    </Field>
                  </SettingGroup>

                  {/* 高级参数 */}
                  <SettingGroup title="高级参数">
                    <div className="flex gap-8">
                      <div className="flex items-center gap-2">
                        <span className="text-base text-san14-text-dim">流式响应</span>
                        <Switch checked={activeProvider?.stream ?? true} onChange={(value) => updateField('stream', value)} />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-base text-san14-text-dim">联网搜索</span>
                        <Switch checked={activeProvider?.webSearch ?? false} onChange={(value) => updateField('webSearch', value)} />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <Field label="上下文大小">
                        <input type="number" value={activeProvider?.contextSize ?? 128000} onChange={(event) => updateField('contextSize', Number(event.target.value))} className="w-full bg-[#4a4540] border border-san14-gold-dim/40 rounded px-3 py-1.5 text-base text-white outline-none focus:border-san14-gold transition-colors" />
                      </Field>
                      <Field label="最大响应 Tokens">
                        <input type="number" value={activeProvider?.maxTokens ?? 8000} onChange={(event) => updateField('maxTokens', Number(event.target.value))} className="w-full bg-[#4a4540] border border-san14-gold-dim/40 rounded px-3 py-1.5 text-base text-white outline-none focus:border-san14-gold transition-colors" />
                      </Field>
                      <Field label="随机性 Temperature">
                        <RangeBar value={activeProvider?.temperature ?? 1} min={0} max={2} step={0.1} onChange={(value) => updateField('temperature', value)} />
                      </Field>
                      <Field label="Top P">
                        <RangeBar value={activeProvider?.topP ?? 1} min={0} max={1} step={0.1} onChange={(value) => updateField('topP', value)} />
                      </Field>
                    </div>
                  </SettingGroup>

                  {/* 测试连接 */}
                  <div className="pt-4 border-t border-san14-gold-dim/20">
                    <Btn onClick={() => void testConnection()} disabled={testingConnection}>
                      <Plug className="w-4 h-4" /> {testingConnection ? '连接中' : '测试连接'}
                    </Btn>
                    {connectionStatus && <p role="status" className={cn('mt-3 text-sm', connectionStatus.includes('失败') ? 'text-[#9b2f28]' : 'text-[#356047]')}>{connectionStatus}</p>}
                  </div>
                </div>
              ) : tab === 'worldbook' ? (
                <div className="space-y-6">
                  <div className="flex flex-wrap gap-3 items-center">
                    {worldbookView === 'books' && <AddButton label="新增世界书" onClick={addWorldbook} />}
                    {worldbookView === 'entries' && <Btn onClick={() => setWorldbookView('books')}>返回世界书</Btn>}
                    {worldbookView === 'entry-detail' && <Btn onClick={() => setWorldbookView('entries')}>返回条目列表</Btn>}
                    {worldbookView === 'entries' && <AddButton label="新增条目" onClick={addLoreEntry} />}
                    <ImportButton onClick={() => loreImportRef.current?.click()} />
                    <Btn onClick={() => downloadLore(worldbookView === 'books' ? undefined : activeWorldbook)}>导出 JSON</Btn>
                    <label className="flex items-center gap-2 text-sm text-white/70">
                      <span>内容模式</span>
                      <select value={loreProfile.contentMode} onChange={(event) => setLoreProfile((current) => ({ ...current, contentMode: event.target.value as LoreProfile['contentMode'] }))} className="min-h-9 rounded border border-[#6f5a2c]/40 bg-[#211d26] px-2 text-white">
                        <option value="safe">安全</option><option value="adult">成人</option><option value="all">全部</option>
                      </select>
                    </label>
                    <input
                      ref={loreImportRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(event) => { const file = event.target.files?.[0]; if (file) void importLore(file); event.currentTarget.value = ''; }}
                    />
                    <span role="status" className="ml-auto text-xs text-[#6f5a2c]">{loreStatus}</span>
                  </div>
                  {worldbookView === 'books' ? (
                    <div className="grid grid-cols-2 gap-3 max-h-[54vh] overflow-y-auto pr-1">
                      {loreProfile.worldbooks.map((book) => (
                        <WorldbookCard
                          key={book.id}
                          name={book.name}
                          enabled={book.enabled}
                          constant={book.builtIn}
                          itemType="book"
                          exportable={book.exportable}
                          keywords={book.entries.length}
                          selected={book.id === activeWorldbookId}
                          onSelect={() => { setActiveWorldbookId(book.id); setLoreProfile((current) => ({ ...current, activeWorldbookId: book.id })); setActiveLoreId(''); setWorldbookView('entries'); }}
                          onToggle={() => updateWorldbook(book.id, { enabled: !book.enabled })}
                          onExportToggle={() => updateWorldbook(book.id, { exportable: !book.exportable })}
                          onDelete={() => deleteWorldbook(book.id)}
                        />
                      ))}
                      <p className="col-span-2 text-xs text-[#6f5a2c]">默认内置世界书不可删除；每本世界书可独立启用、导出和编辑。</p>
                    </div>
                  ) : worldbookView === 'entries' ? (
                    <div className="space-y-5">
                      {activeWorldbook && <div className="border border-[#6f5a2c]/30 bg-white/20 p-4 sm:p-5">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                          <div className="grid flex-1 gap-3 sm:grid-cols-2"><Field label="世界书名称"><input value={activeWorldbook.name} onChange={(event) => updateWorldbook(activeWorldbook.id, { name: event.target.value })} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white" /></Field><Field label="说明"><input value={activeWorldbook.description} onChange={(event) => updateWorldbook(activeWorldbook.id, { description: event.target.value })} className="w-full bg-[#0d0c12] border border-white/10 rounded px-3 py-2 text-white" /></Field></div>
                          <div className="flex flex-wrap items-center gap-3 text-sm text-white/75"><label className="flex items-center gap-2"><Switch checked={activeWorldbook.enabled} onChange={(enabled) => updateWorldbook(activeWorldbook.id, { enabled })} />启用</label><label className="flex items-center gap-2"><Switch checked={activeWorldbook.exportable} onChange={(exportable) => updateWorldbook(activeWorldbook.id, { exportable })} />允许导出</label><Btn onClick={() => downloadLore(activeWorldbook)}>导出本书</Btn></div>
                        </div>
                        <p className="mt-3 text-xs text-white/40">{activeWorldbook.entries.length} 个条目 · 修改会自动保存</p>
                      </div>}
                      <div className="max-h-[58vh] space-y-3 overflow-y-auto pr-1">
                        {activeWorldbook?.entries.map((entry) => (
                          <div key={entry.id}>
                            <WorldbookCard name={entry.name} enabled={entry.enabled} constant={entry.constant} keywords={entry.keywords.length} selected={entry.id === activeLoreId} onSelect={() => { setActiveLoreId(entry.id); setWorldbookView('entry-detail'); }} onToggle={() => updateLoreEntry(entry.id, { enabled: !entry.enabled })} onDelete={() => deleteLoreEntry(entry.id)} />
                          </div>
                        ))}
                        {activeWorldbook?.entries.length === 0 && <p className="py-10 text-center text-sm text-[#6f5a2c]">暂无条目，点击右上角新增条目</p>}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {activeWorldbook && <div className="border border-[#6f5a2c]/30 bg-white/20 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-xs uppercase tracking-[0.24em] text-[#6f5a2c]">条目详情</p>
                            <h3 className="mt-1 text-xl text-[#2e2319]">{activeWorldbook.entries.find((entry) => entry.id === activeLoreId)?.name ?? '未选择条目'}</h3>
                          </div>
                          <span className="text-xs text-[#6f5a2c]">修改会自动保存</span>
                        </div>
                      </div>}
                      {activeWorldbook?.entries.find((entry) => entry.id === activeLoreId) ? (
                        <LoreEntryEditor
                          entry={activeWorldbook.entries.find((entry) => entry.id === activeLoreId)!}
                          onChange={(patch) => updateLoreEntry(activeLoreId, patch)}
                        />
                      ) : <p className="py-16 text-center text-sm text-[#6f5a2c]">请选择一个条目</p>}
                    </div>
                  )}
                </div>
              ) : tab === 'preset' ? (
                <div className="space-y-6">
                  {/* 预设选择器 + 新建/复制/删除 */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-[#2e2319]">当前预设</span>
                      <select value={activePresetId} onChange={(e) => setActivePresetId(e.target.value)} className="bg-[#4a4540] border border-[#6f5a2c]/40 text-white rounded px-3 py-1 text-base outline-none focus:border-[#c9a951]">
                        {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <Btn onClick={() => {}}>新建</Btn>
                      <Btn onClick={() => {}}>复制</Btn>
                      <Btn onClick={() => {}}>删除</Btn>
                    </div>
                  </div>

                  {/* 采样参数 */}
                  <SettingGroup title="采样参数">
                    <SettingItem title="Temperature" desc="随机性（0-2）">
                      <RangeBar value={activePreset?.temperature} defaultValue={1} min={0} max={2} step={0.1} onChange={(v) => updatePresetField('temperature', v)} />
                    </SettingItem>
                    <SettingItem title="Top P" desc="核采样（0-1）">
                      <RangeBar value={activePreset?.topP} defaultValue={1} min={0} max={1} step={0.1} onChange={(v) => updatePresetField('topP', v)} />
                    </SettingItem>
                    <SettingItem title="上下文大小" desc="max context tokens">
                      <input type="number" value={activePreset?.contextSize ?? 128000} onChange={(e) => updatePresetField('contextSize', Number(e.target.value))} className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 rounded px-3 py-2 text-base text-white outline-none focus:border-[#c9a951]" />
                    </SettingItem>
                    <SettingItem title="最大响应" desc="max tokens">
                      <input type="number" value={activePreset?.maxTokens ?? 8000} onChange={(e) => updatePresetField('maxTokens', Number(e.target.value))} className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 rounded px-3 py-2 text-base text-white outline-none focus:border-[#c9a951]" />
                    </SettingItem>
                  </SettingGroup>

                  {/* Prompt 装配列表（每项：开关 + 名字 + 位置） */}
                  <SettingGroup title="Prompt 装配">
                    <div className="space-y-2">
                      {activePreset?.prompts.map((pp) => (
                        <div key={pp.id} className="flex items-center gap-3 bg-[rgba(30,22,16,0.6)] rounded-md px-3 py-2 border border-[#6f5a2c]/30">
                          <Switch checked={pp.enabled} onChange={() => togglePrompt(pp.id)} />
                          <span className="text-white flex-1">{pp.name}</span>
                          <span className="text-xs text-[#6b5d48]">{pp.position}</span>
                        </div>
                      ))}
                    </div>
                  </SettingGroup>
                </div>
              ) : tab === 'image' ? (
                <div className="space-y-6">
                  <SettingGroup title="功能开关">
                    <SettingItem title="启用正文生图" desc="剧情锚点自动触发生图">
                      <Switch defaultChecked />
                    </SettingItem>
                    <SettingItem title="自动画像生成" desc="角色出场自动绘制立绘">
                      <Switch />
                    </SettingItem>
                  </SettingGroup>

                  <SettingGroup title="连接配置">
                    <Field label="生图引擎">
                      <div className="flex gap-2">
                        {['NovelAI', 'ComfyUI', '其他'].map((e) => (
                          <Btn key={e} onClick={() => setImgEngine(e)} className={'flex-1 ' + (imgEngine === e ? 'bg-[#c9a951]/15 border-[#c9a951]' : '')}>{e}</Btn>
                        ))}
                      </div>
                    </Field>
                    <Field label="服务商">
                      <select className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 text-white rounded px-3 py-2 text-base outline-none focus:border-[#c9a951]">
                        <option>OpenAI</option>
                        <option>Grok</option>
                        <option>自定义</option>
                      </select>
                    </Field>
                    <Field label="API 端点">
                      <input type="text" defaultValue="https://api.openai.com/v1" className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 rounded px-3 py-2 text-base text-white outline-none focus:border-[#c9a951]" />
                    </Field>
                    <Field label="API 密钥">
                      <input type="password" defaultValue="sk-..." className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 rounded px-3 py-2 text-base text-white outline-none focus:border-[#c9a951]" />
                    </Field>
                    <Field label="模型">
                      <div className="flex gap-2">
                        <input type="text" defaultValue="gpt-image-2-c" className="flex-1 bg-[#4a4540] border border-[#6f5a2c]/40 rounded px-3 py-2 text-base text-white outline-none focus:border-[#c9a951]" />
                        <Btn><RefreshCw className="w-3.5 h-3.5" /> 获取</Btn>
                      </div>
                    </Field>
                  </SettingGroup>

                  <SettingGroup title="出图参数">
                    <Field label="画面尺寸">
                      <select className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 text-white rounded px-3 py-2 text-base outline-none focus:border-[#c9a951]">
                        <option>1024x1024</option>
                        <option>1536x1024 横版</option>
                        <option>832x1216 竖版</option>
                      </select>
                    </Field>
                    <Field label="出图方式">
                      <div className="grid grid-cols-3 gap-2">
                        {[{ id: 'grid', t: '单图网格', d: '分镜宫格，最快' }, { id: 'seq', t: '独立顺序', d: '按剧情连贯' }, { id: 'conc', t: '独立并发', d: '并行极速' }].map((m) => (
                          <button key={m.id} onClick={() => setOutMode(m.id)} className={'p-3 rounded-md border text-left transition-colors ' + (outMode === m.id ? 'bg-[#c9a951]/15 border-[#c9a951]' : 'bg-[#4a4540] border-[#6f5a2c]/40 hover:border-[#c9a951]')}>
                            <div className="text-white text-sm font-medium">{m.t}</div>
                            <div className="text-xs text-[#6b5d48] mt-1">{m.d}</div>
                          </button>
                        ))}
                      </div>
                    </Field>
                    <SettingItem title="生图数量" desc="每次生成张数（1-9）">
                      <RangeBar defaultValue={1} min={1} max={9} />
                    </SettingItem>
                  </SettingGroup>

                  <SettingGroup title="提示词">
                    <Field label="正向提示词">
                      <textarea rows={3} defaultValue="masterpiece, highly detailed, cinematic lighting..." className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 rounded px-3 py-2 text-base text-white outline-none focus:border-[#c9a951] font-mono resize-none" />
                    </Field>
                    <Field label="负向提示词">
                      <textarea rows={2} defaultValue="lowres, bad anatomy, bad hands, cropped..." className="w-full bg-[#4a4540] border border-[#6f5a2c]/40 rounded px-3 py-2 text-base text-white outline-none focus:border-[#c9a951] font-mono resize-none" />
                    </Field>
                  </SettingGroup>
                </div>
              ) : (
                <div className="text-san14-text-dim tracking-wider py-12 text-center">· 待 建 ·</div>
              )}
            </div>
          </section>

          {/* 立绘位（非 API 页右边留空，后续放角色立绘） */}
          {tab !== 'api' && TAB_PORTRAITS[tab] && (
            <div className={cn('settings-screen-portrait w-[30%] flex items-end justify-center overflow-hidden relative', tab === 'worldbook' && 'settings-worldbook-portrait')}>
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom,rgba(201,169,81,0.28),transparent_65%)] blur-2xl pointer-events-none" />
              <img src={TAB_PORTRAITS[tab]} alt="立绘" draggable={false} className={cn('relative max-h-full max-w-full object-contain [filter:drop-shadow(0_0_12px_rgba(201,169,81,0.25))]', tab === 'worldbook' ? 'scale-110' : tab === 'audio' ? 'translate-y-6 scale-110' : '')} />
            </div>
          )}
        </main>

        {/* 底部按键提示栏 */}
        <footer className="relative pt-4 mt-4 shrink-0">
          <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-san14-gold/40 to-transparent" />
          <div className="flex justify-between items-center text-base text-san14-text-dim">
            <button onClick={onBack} className="flex items-center gap-2 hover:text-san14-gold transition-colors">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-san14-gold/50 text-sm">←</span>
              <span className="tracking-wider">返回主菜单</span>
              <span className="text-xs text-san14-text-faint">Esc</span>
            </button>
            <span role="status" className="text-xs text-san14-text-faint tracking-widest">{saveStatus} · SYSTEM_CONFIG v1.0</span>
          </div>
        </footer>
      </div>

      {/* 添加服务商 modal（全屏遮罩 + 居中弹窗，点遮罩或取消关闭） */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4" onClick={() => setShowAddModal(false)}>
          <div className="w-full max-w-[460px] bg-san14-panel border border-san14-gold-dim/30 rounded-xl shadow-2xl shadow-black/80 p-5 flex flex-col gap-4" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="text-lg font-semibold text-san14-gold-bright tracking-wide">选择服务商</h3>
              <p className="text-sm text-san14-text-dim mt-1.5 leading-relaxed">选择要添加的服务商类型，添加后可在右侧填写密钥与模型配置。</p>
            </div>
            <div className="flex flex-col gap-2.5">
              {PROVIDER_PRESETS.map((preset) => {
                const Icon = preset.icon;
                return (
                  <button
                    key={preset.name}
                    onClick={() => addProvider(preset)}
                    className="group flex items-center justify-between w-full p-3 rounded-lg bg-san14-ink2/60 hover:bg-san14-panel3 border border-san14-gold-dim/10 hover:border-san14-gold/50 transition-all duration-200 text-left"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="shrink-0 text-san14-gold/70 group-hover:text-san14-gold-bright transition-colors">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base text-san14-text group-hover:text-san14-gold-bright truncate">{preset.name}</span>
                          {'recommended' in preset && preset.recommended && (
                            <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-san14-gold/10 text-san14-gold border border-san14-gold/30">推荐</span>
                          )}
                        </div>
                        <span className="text-xs text-san14-text-dim truncate mt-0.5">{preset.desc}</span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-san14-text-faint group-hover:text-san14-gold group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end pt-1">
              <button onClick={() => setShowAddModal(false)} className="px-4 py-1.5 text-sm text-san14-text-dim bg-san14-panel2 hover:bg-san14-panel3 border border-san14-gold-dim/20 rounded transition-colors">取消</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 剧本选择卡片（暗金渐变边框 + hover 书页翻开）
function ScenarioCard({ scenario, selected, onClick }: { scenario: Scenario; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('relative h-36 w-40 shrink-0 origin-bottom-right rounded-lg p-4 text-left transition-all duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8cd80] sm:w-48 xl:w-52', selected ? 'rotate-0' : 'hover:rotate-6')}
      style={{
        background: selected
          ? 'linear-gradient(#2e2319,#2e2319) padding-box, linear-gradient(145deg, transparent 20%, #c9a951, #e8cd80) border-box'
          : 'linear-gradient(#1a1410,#1a1410) padding-box, linear-gradient(145deg, transparent 35%, #6f5a2c, #c9a951) border-box',
        border: '2px solid transparent',
      }}
    >
      <div className="text-[#e8cd80] text-sm">{scenario.年份}年</div>
      <div className="text-white text-lg font-semibold mt-1">{scenario.名称.replace(/^\d+年 /, '')}</div>
      <div className="text-white/50 text-xs mt-auto">{scenario.势力.length}路诸侯</div>
    </button>
  );
}

// 书页翻开角按钮（hover 角掀起，页面跳转用）
function PageTurnButton({ children, onClick, direction }: { children: ReactNode; onClick: () => void; direction: 'back' | 'next' }) {
  return (
    <button
      onClick={onClick}
      className={cn('group relative px-8 py-3 rounded-md text-white font-medium transition-all duration-500', direction === 'next' ? 'origin-bottom-right hover:rotate-3 hover:shadow-[0_8px_24px_rgba(0,0,0,0.6)]' : 'origin-bottom-left hover:-rotate-3 hover:shadow-[0_8px_24px_rgba(0,0,0,0.6)]')}
      style={{
        background: 'linear-gradient(#1a1410,#1a1410) padding-box, linear-gradient(145deg, transparent 30%, #c9a951, #e8cd80) border-box',
        border: '2px solid transparent',
      }}
    >
      {children}
    </button>
  );
}

// 开局向导第一步：剧本选择（上卡片横排 + 下背景描述 + 左下返回 + 右下进入）
function ScenarioSelectScreen({ onBack, onEnter }: { onBack: () => void; onEnter: (scenarioId: string) => void }) {
  const [selectedId, setSelectedId] = useState(SCENARIOS[0].id);
  const [page, setPage] = useState(0);
  const perPage = 6;
  const totalPages = Math.ceil(SCENARIOS.length / perPage);
  const pageScenarios = SCENARIOS.slice(page * perPage, page * perPage + perPage);
  const current = SCENARIOS.find((s) => s.id === selectedId) ?? SCENARIOS[0];
  const locked = selectedId !== '184';
  const scenarioHeroes = SCENARIO_HEROES[current.id] ?? [];

  return (
    <div className="min-h-screen flex flex-col select-none" style={{ fontFamily: '"Microsoft YaHei","微软雅黑",sans-serif' }}>
      {/* 顶部卡片栏（独立一栏，书纹理底） */}
      <div className="shrink-0 px-8 pt-6 pb-4 border-b border-[#6f5a2c]/50" style={{ background: 'repeating-linear-gradient(90deg, transparent, transparent 3px, rgba(0,0,0,0.06) 3px, rgba(0,0,0,0.06) 4px), linear-gradient(180deg, #3a2d20 0%, #2a1f15 100%)' }}>
        <h1 className="text-2xl text-[#e8cd80] tracking-[0.3em] mb-4">选择起始剧本</h1>
        <div className="flex items-center gap-4">
          <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="shrink-0 p-2 rounded-full border border-[#c9a951]/50 text-[#e8cd80] hover:bg-[#c9a951]/10 transition-colors disabled:opacity-25 disabled:pointer-events-none">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <div className="flex flex-1 justify-start gap-3 overflow-x-auto pb-2 xl:justify-center">
            {pageScenarios.map((s) => (
              <ScenarioCard key={s.id} scenario={s} selected={s.id === selectedId} onClick={() => setSelectedId(s.id)} />
            ))}
          </div>
          <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page === totalPages - 1} className="shrink-0 p-2 rounded-full border border-[#c9a951]/50 text-[#e8cd80] hover:bg-[#c9a951]/10 transition-colors disabled:opacity-25 disabled:pointer-events-none">
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* 下方背景图区（等比例 contain，高度填满不滚动） */}
      <div className="flex-1 relative overflow-hidden flex justify-center items-center">
        {/* 底背景：黑底渐变 + 噪点纹理 */}
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.5) 0%, #000 50%, #000 100%)' }}>
          <svg className="absolute inset-0 w-full h-full opacity-25">
            <filter id="bg-noise"><feTurbulence type="fractalNoise" baseFrequency="0.1" numOctaves={8} /></filter>
            <rect width="100%" height="100%" filter="url(#bg-noise)" />
          </svg>
        </div>
        <img src={assetUrl('scenario-bg.png')} className={cn('absolute top-0 left-1/2 -translate-x-1/2 h-full w-auto object-contain transition-all duration-300', locked && 'opacity-20 blur-sm')} draggable={false} />
        <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,0.85) 100%)' }} />
        {/* 剧本主视觉人物由剧本 ID 驱动，首次进入即可常驻显示。 */}
        {scenarioHeroes.map((hero) => (
          <img
            key={`${current.id}-${hero.name}`}
            src={avatarUrl(hero.name)}
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="sync"
            className="pointer-events-none absolute z-10 w-44 transition-opacity duration-300 sm:w-52"
            style={{
              left: hero.left,
              top: hero.top,
              transform: 'translate(-50%,-50%)',
              WebkitMaskImage: 'radial-gradient(circle, black 50%, transparent 92%)',
              maskImage: 'radial-gradient(circle, black 50%, transparent 92%)',
            }}
            draggable={false}
          />
        ))}
        <div className={cn('absolute bottom-32 left-12 z-10 transition-all duration-300', locked && 'opacity-20 blur-sm')}>
        <div className="max-w-xl">
          <div className="text-[#e8cd80] text-3xl font-semibold mb-2">{current.名称}</div>
          <div className="text-white/60 text-sm mb-4">{current.年份}年 {current.月份}月 · {current.势力.length}路诸侯</div>
          <p className="text-white/85 leading-relaxed mb-4">{current.简介}</p>
          <div className="text-white/60 text-sm">主要势力：{current.势力.slice(0, 4).map((f) => f.名称).join('、')}</div>
        </div>
      </div>

      {/* 暂未开放提示 */}
      {locked && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
          <div className="text-[#e8cd80] text-5xl font-bold tracking-[0.3em] drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">暂未开放内容</div>
        </div>
      )}

      {/* 左下返回 */}
      <div className="absolute bottom-12 left-12 z-10">
        <PageTurnButton onClick={onBack} direction="back">← 返回</PageTurnButton>
      </div>

      {/* 右下进入 */}
      <div className={cn('absolute bottom-12 right-12 z-10 transition-opacity', locked && 'opacity-40 pointer-events-none')}>
        <PageTurnButton onClick={() => onEnter(selectedId)} direction="next">进入此剧本 →</PageTurnButton>
      </div>
      </div>
    </div>
  );
}

// 开局向导第二步：选择扮演方式（君主/武将/自定义）
function CharacterSelectScreen({ scenarioId, onBack, onSelect }: { scenarioId: string; onBack: () => void; onSelect: (type: 'lord' | 'officer' | 'custom') => void }) {
  const [selectedType, setSelectedType] = useState<'lord' | 'officer' | 'custom' | null>(null);
  const options = [
    { type: 'lord' as const, icon: Crown, title: '君主', desc: '扮演一方势力的主公，逐鹿天下，招贤纳士' },
    { type: 'officer' as const, icon: Sword, title: '武将', desc: '扮演剧本中的已有武将，效忠主公，沙场建功' },
    { type: 'custom' as const, icon: UserPlus, title: '自定义', desc: '乱入角色，自由创建身世，书写自己的传奇' },
  ];
  return (
    <div className="relative min-h-screen select-none overflow-y-auto pb-28" style={{ fontFamily: '"Microsoft YaHei","微软雅黑",sans-serif' }}>
      {/* 底背景：黑底渐变 + 噪点 */}
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse at bottom, rgba(60,20,0,0.4) 0%, rgb(30,10,0) 60%, rgba(0,0,0,1) 100%)' }}>
        <svg className="absolute inset-0 w-full h-full opacity-40">
          <filter id="ember-texture">
            <feTurbulence result="noise" numOctaves={3} baseFrequency="0.045" type="fractalNoise" />
            <feGaussianBlur result="blur" stdDeviation="2.5" in="noise" />
            <feMorphology operator="dilate" radius={1} in="blur" result="morphed" />
            <feSpecularLighting result="specular" lightingColor="#ff6600" specularExponent={20} specularConstant="1.1" surfaceScale={4} in="morphed">
              <feDistantLight elevation={40} azimuth={270} />
            </feSpecularLighting>
            <feComposite result="lit" operator="over" in2="SourceGraphic" in="specular" />
            <feBlend mode="multiply" in2="lit" in="SourceGraphic" />
          </filter>
          <rect width="100%" height="100%" filter="url(#ember-texture)" />
        </svg>
      </div>

      {/* 标题 */}
      <div className="relative z-10 pt-12 text-center">
        <h1 className="text-3xl text-[#e8cd80] tracking-[0.4em] font-semibold">选择扮演方式</h1>
        <p className="text-white/40 text-sm mt-3">当前剧本：{scenarioId}</p>
      </div>

      {/* 三个选项卡片 */}
      <div className="relative z-10 flex min-h-[calc(100vh-12rem)] flex-col items-center justify-center gap-6 px-6 py-10 md:flex-row md:gap-10 md:px-12">
        {options.map(({ type, icon: Icon, title, desc }) => (
          <div
            key={type}
            onClick={() => setSelectedType(type)}
            className={cn('group relative h-72 w-full max-w-72 p-6 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-all duration-500 origin-bottom-right md:h-96', selectedType === type ? 'shadow-[0_0_24px_rgba(201,169,81,0.5)]' : 'hover:rotate-3 hover:shadow-[0_8px_32px_rgba(0,0,0,0.6)]')}
            style={{ background: selectedType === type ? 'linear-gradient(#2e2319,#2e2319) padding-box, linear-gradient(145deg, transparent 20%, #c9a951, #e8cd80) border-box' : 'linear-gradient(#1a1410,#1a1410) padding-box, linear-gradient(145deg, transparent 35%, #6f5a2c, #c9a951) border-box', border: '2px solid transparent' }}
          >
            <Icon className="w-16 h-16 text-[#c9a951] mb-6 group-hover:text-[#e8cd80] transition-colors" />
            <div className="text-[#e8cd80] text-2xl font-semibold mb-3">{title}</div>
            <p className="text-white/60 text-sm text-center leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      {/* 左下返回 */}
      <div className="absolute bottom-12 left-12 z-10">
        <PageTurnButton onClick={onBack} direction="back">← 返回</PageTurnButton>
      </div>

      {/* 右下下一步（未选中灰色不可点） */}
      <div className={cn('absolute bottom-12 right-12 z-10 transition-opacity', !selectedType && 'opacity-40 pointer-events-none')}>
        <PageTurnButton onClick={() => selectedType && onSelect(selectedType)} direction="next">下一步 →</PageTurnButton>
      </div>
    </div>
  );
}

function OfficerSelectScreen({ scenarioId, onBack, onStart }: { scenarioId: string; onBack: () => void; onStart: (setup: CharacterSetup) => Promise<void> }) {
  const scenario = SCENARIOS.find((item) => item.id === scenarioId);
  const [officers, setOfficers] = useState<OfficerCandidate[]>([]);
  const [selectedName, setSelectedName] = useState('');
  const [query, setQuery] = useState('');
  const [force, setForce] = useState('全部势力');
  const [loadError, setLoadError] = useState('');
  const [startError, setStartError] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import('@/content/san14OpeningCandidates').then(({ listSan14OpeningOfficerCandidates }) => {
      if (cancelled) return;
      return listSan14OpeningOfficerCandidates(scenarioId).then((candidates) => {
        if (cancelled) return;
        setOfficers(candidates);
        setSelectedName(candidates[0]?.姓名 ?? '');
      });
    }).catch(() => { if (!cancelled) setLoadError('武将名册加载失败。'); });
    return () => { cancelled = true; };
  }, [scenarioId]);

  const forces = useMemo(() => ['全部势力', ...new Set(officers.map((item) => item.势力))], [officers]);
  const filtered = useMemo(() => officers.filter((item) => {
    const matchesQuery = !query.trim() || item.姓名.includes(query.trim()) || item.都市.includes(query.trim());
    return matchesQuery && (force === '全部势力' || item.势力 === force);
  }), [force, officers, query]);
  const selected = officers.find((item) => item.姓名 === selectedName);
  const selectedForce = scenario?.势力.find((item) => item.名称 === selected?.势力);
  const start = async () => {
    if (!selected || !scenario || isStarting) return;
    const principle = PRINCIPLES.includes(selected.主义 as (typeof PRINCIPLES)[number]) ? selected.主义 as (typeof PRINCIPLES)[number] : '割据';
    const isFreeOfficer = selected.势力 === '在野';
    const faction = selectedForce?.领袖 ?? '在野';
    const cities = selectedForce?.据点 ?? [selected.都市];
    setIsStarting(true);
    setStartError('');
    try {
      await onStart({
        剧本ID: scenario.id,
        姓名: selected.姓名,
        性别: selected.性别 === '女' ? '女' : '男',
        年龄: Math.min(120, Math.max(18, scenario.年份 - selected.出生)),
        身份类型: '武将',
        阵营: selected.势力,
        势力领袖: faction,
        官职: isFreeOfficer ? '在野' : '属将',
        所在地域: selected.都市,
        据点: cities,
        武将数: selectedForce?.武将数 ?? 1,
        主义: principle,
        五维: selected.五维,
        初始危机: scenario.简介,
      });
    } catch (error) {
      setStartError(error instanceof Error ? error.message : '武将开局建档失败。');
      setIsStarting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#050a12] text-[#dce5ee]" style={{ fontFamily: '"Microsoft YaHei","微软雅黑",sans-serif' }}>
      <img src={assetUrl('main-bg.png')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm" draggable={false} />
      <div className="absolute inset-0 bg-[linear-gradient(115deg,rgba(4,9,16,0.99),rgba(9,20,34,0.92)_55%,rgba(3,7,12,0.98))]" />
      <div className="relative z-10 grid h-dvh min-h-[42rem] grid-rows-[auto_minmax(0,1fr)_auto]">
        <header className="flex flex-wrap items-end gap-4 border-b border-[#c5a65d]/25 px-5 py-5 sm:px-8">
          <div><p className="text-xs tracking-[0.28em] text-[#9c8657]">OFFICER START</p><h1 className="mt-1 text-2xl font-semibold text-[#f0d58f]">选择武将</h1></div>
          <p className="text-sm text-white/40">{scenario?.名称} · {officers.length || '—'}名可选择武将（含在野）</p>
          <div className="ml-auto flex w-full gap-2 sm:w-auto">
            <input aria-label="搜索武将" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="姓名或城池" className="min-h-11 min-w-0 flex-1 border border-white/10 bg-[#080f19] px-3 text-sm outline-none focus:border-[#c5a65d]/60 sm:w-48" />
            <select aria-label="筛选势力" value={force} onChange={(event) => setForce(event.target.value)} className="min-h-11 border border-white/10 bg-[#080f19] px-3 text-sm outline-none focus:border-[#c5a65d]/60">{forces.map((item) => <option key={item}>{item}</option>)}</select>
          </div>
        </header>

        <main className="grid min-h-0 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <aside className="min-h-0 overflow-y-auto border-r border-white/10 bg-[#070d15]/85 p-3" aria-label="武将名册">
            {filtered.map((item) => (
              <button key={item.姓名} type="button" onClick={() => { setSelectedName(item.姓名); setStartError(''); }} className={cn('mb-2 grid min-h-16 w-full grid-cols-[3rem_1fr_auto] items-center gap-3 border px-3 text-left transition', selectedName === item.姓名 ? 'border-[#c5a65d]/65 bg-[#13243a]' : 'border-white/8 bg-[#0b141f] hover:border-white/20')}>
                <span className="relative grid size-10 place-items-center overflow-hidden border border-white/10 bg-[#07101d] text-[#74859a]">{item.姓名.slice(0, 1)}<img src={avatarUrl(item.姓名)} alt={`${item.姓名}头像`} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: getCharacterAsset(item.姓名).avatarPosition }} onError={(event) => { event.currentTarget.style.display = 'none'; }} /></span>
                <span className="min-w-0"><strong className="block truncate text-sm text-white">{item.姓名}</strong><span className="block truncate text-xs text-white/35">{item.势力} · {item.都市}</span></span>
                <span className="text-xs text-[#d1b56d]">武 {item.五维.武力}</span>
              </button>
            ))}
            {!filtered.length && <p className="py-16 text-center text-sm text-white/35">没有符合条件的武将</p>}
          </aside>

          <section className="min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8">
            {selected ? <div className="mx-auto grid max-w-5xl gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
              <div>
                <div className="relative aspect-[3/4] overflow-hidden border border-[#b99a58]/45 bg-[#07101d]">
                  <span className="absolute inset-0 grid place-items-center text-6xl text-[#516175]">{selected.姓名[0]}</span>
                  <img key={`${selected.姓名}-portrait`} src={portraitUrl(selected.姓名)} alt={`${selected.姓名}立绘`} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: getCharacterAsset(selected.姓名).portraitPosition }} onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#03070d] via-[#06101b]/90 to-transparent px-5 pb-5 pt-20"><h2 className="text-3xl font-semibold text-white">{selected.姓名}</h2><p className="mt-2 text-sm text-[#d7bd78]">{selected.势力}麾下 · {selected.都市}</p></div>
                </div>
                <div className="grid grid-cols-3 border-x border-b border-[#b99a58]/30 bg-[#07101d] text-center text-xs"><span className="p-3">{selected.性别}</span><span className="border-x border-white/8 p-3">{scenario ? scenario.年份 - selected.出生 : '—'}岁</span><span className="p-3">{selected.主义}</span></div>
              </div>
              <div className="space-y-5">
                <div className="border border-white/10 bg-[#0a1420]/90 p-5"><p className="text-xs tracking-[0.24em] text-[#9c8657]">SERVICE RECORD</p><h3 className="mt-2 text-xl text-white">{selected.势力 === '在野' ? '在野身份' : `效力于 ${selectedForce?.领袖 ?? selected.势力}`}</h3><p className="mt-3 text-sm leading-6 text-white/50">{selected.势力 === '在野' ? `当前在${selected.都市}活动，尚未归属任何势力。` : `以属将身份从 ${selected.都市} 开始。开局共享所属势力的世界背景，但没有君主权限、直属城池或默认部下。`}</p></div>
                <div className="grid grid-cols-5 gap-px border border-white/10 bg-white/10">{Object.entries(selected.五维).map(([name, value]) => <div key={name} className="bg-[#0a1420] p-3 text-center"><span className="block text-xs text-white/35">{name}</span><strong className="mt-1 block text-xl text-[#f0d58f]">{value}</strong></div>)}</div>
                <div className="border border-white/10 bg-[#0a1420]/90 p-5"><h3 className="text-sm text-white/45">个性</h3><div className="mt-3 flex flex-wrap gap-2">{selected.个性.map((item) => <span key={item.名称} title={item.效果描述} className={cn('border px-2 py-1 text-xs', personalityClass(item.颜色))}><span className="mr-1 text-[10px] opacity-70">{item.颜色}</span>{item.名称}</span>)}</div><p className="mt-3 text-xs text-white/30">金：稀有核心　蓝：正面　红：负面</p></div>
                <div className="border border-white/10 bg-[#0a1420]/90 p-5"><h3 className="text-sm text-white/45">战法</h3><div className="mt-3"><TacticReferenceList tactics={selected.战法.slice(0, 8)} tone="blue" /></div></div>
                <div className="border border-white/10 bg-[#0a1420]/90 p-5"><h3 className="text-sm text-white/45">阵型</h3><div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">{Object.entries(selected.阵型).map(([name, grade]) => { const reference = getFormationReference(name); return <div key={name} title={reference ? `${reference.type}：${reference.description}` : undefined} className={cn('group relative aspect-square border flex flex-col items-center justify-center text-xs', grade === 'A' || grade === 'B' ? 'border-[#c9a951]/60 text-[#e8cd80] bg-[#c9a951]/10' : 'border-[#6f5a2c]/30 text-[#6b5d48] bg-[#1a1410]/40')}><span>{name}</span><span className="text-[10px] opacity-70">{grade}</span>{reference && <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-48 -translate-x-1/2 border border-[#b99a58]/45 bg-[#08111c] p-2 text-left text-[11px] leading-5 text-[#c8d2dc] shadow-xl group-hover:block">{reference.type}：{reference.description}</span>}</div>; })}</div></div>
              </div>
            </div> : <div className="grid h-full place-items-center text-white/35">{loadError || '正在整理剧本武将名册…'}</div>}
          </section>
        </main>

        <footer className="flex items-center justify-between border-t border-[#c5a65d]/20 bg-[#050a12]/95 px-5 py-4 sm:px-8">
          <button type="button" onClick={onBack} className="min-h-11 border border-white/12 px-5 text-sm text-white/65 hover:border-[#c5a65d]/50">← 返回身份选择</button>
          <div className="flex items-center gap-4">{startError && <p role="alert" className="text-sm text-[#efab9d]">{startError}</p>}<button type="button" onClick={() => void start()} disabled={!selected || isStarting} className="min-h-11 bg-[#b4934d] px-6 font-semibold text-[#08101a] hover:bg-[#d7bc76] disabled:cursor-not-allowed disabled:opacity-40">{isStarting ? '建档中…' : '以此武将开始'}</button></div>
        </footer>
      </div>
    </div>
  );
}

const CUSTOM_ARCHETYPE_STATS: Record<CustomOpeningDraft['archetype'], CharacterSetup['五维']> = {
  统帅: { 统率: 85, 武力: 72, 智力: 68, 政治: 55, 魅力: 70 },
  猛将: { 统率: 72, 武力: 90, 智力: 48, 政治: 42, 魅力: 68 },
  谋士: { 统率: 62, 武力: 38, 智力: 92, 政治: 78, 魅力: 70 },
  政才: { 统率: 55, 武力: 42, 智力: 80, 政治: 92, 魅力: 72 },
  名士: { 统率: 58, 武力: 48, 智力: 78, 政治: 76, 魅力: 92 },
};

function CustomOpeningScreen({ scenarioId, onBack, onStart }: { scenarioId: string; onBack: () => void; onStart: (setup: CharacterSetup) => Promise<void> }) {
  const scenario = SCENARIOS.find((item) => item.id === scenarioId);
  const [draft, setDraft] = useState(() => defaultCustomOpeningDraft(scenarioId));
  const [ready, setReady] = useState(false);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState('正在读取草稿');
  const [error, setError] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    void loadCustomOpeningDraft(scenarioId).then((value) => { setDraft(value); setReady(true); setStatus(value.updatedAt ? '已恢复上次草稿' : '新草稿'); }).catch(() => { setReady(true); setStatus('草稿读取失败，使用默认值'); });
  }, [scenarioId]);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => void saveCustomOpeningDraft(draft).then(() => setStatus('草稿已保存')).catch(() => setStatus('草稿保存失败')), 350);
    return () => window.clearTimeout(timer);
  }, [draft, ready]);

  const patchDraft = (patch: Partial<CustomOpeningDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const forces = scenario?.势力 ?? [];
  const chosenForce = forces.find((item) => item.名称 === draft.force);
  const cities = draft.service === '仕官' ? chosenForce?.据点 ?? [] : Array.from(new Set(forces.flatMap((item) => item.据点)));
  const finalCity = cities.includes(draft.city) ? draft.city : cities[0] ?? '洛阳';
  const openingText = [
    `我的姓名是${draft.name.trim()}，${draft.age}岁，以${draft.archetype}之才立身，奉行${draft.ideology}。`,
    draft.service === '仕官' ? `我已投效${draft.force}，现身在${finalCity}。` : `我暂为在野之身，现身在${finalCity}。`,
    draft.openingBody.trim(),
  ].filter(Boolean).join('\n\n');

  const validateStep = () => {
    if (draft.step === 1 && !draft.name.trim()) return '请填写姓名。';
    if (draft.step === 2 && draft.service === '仕官' && !draft.force) return '请选择效力势力。';
    if (draft.step === 4 && draft.openingBody.trim().length < 10) return '开场正文至少写 10 个字。';
    return '';
  };
  const next = () => { const message = validateStep(); if (message) { setError(message); return; } setError(''); if (draft.step < 4) patchDraft({ step: draft.step + 1 }); else setPreview(true); };
  const start = async () => {
    if (!scenario || isStarting) return;
    const message = validateStep();
    if (message) { setError(message); setPreview(false); return; }
    setIsStarting(true); setError('');
    try {
      const forceName = draft.service === '仕官' ? draft.force : '在野';
      await onStart({
        剧本ID: scenario.id, 姓名: draft.name.trim(), 性别: draft.gender, 年龄: draft.age,
        身份类型: '自定义', 阵营: forceName, 势力领袖: chosenForce?.领袖 ?? draft.name.trim(), 官职: draft.service === '仕官' ? '客将' : '白身',
        所在地域: finalCity, 据点: chosenForce?.据点 ?? [], 武将数: chosenForce?.武将数 ?? 1,
        主义: draft.ideology, 五维: CUSTOM_ARCHETYPE_STATS[draft.archetype], 初始危机: scenario.简介, 开场正文: openingText,
      });
      await clearCustomOpeningDraft(scenarioId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '自定义开局建档失败。');
      setIsStarting(false);
    }
  };

  const stepTitle = ['身份', '归属与地点', '能力倾向', '开场正文'][draft.step - 1];
  return <div className="relative min-h-screen overflow-hidden bg-[#070b11] text-[#dce4ec]" style={{ fontFamily: '"Microsoft YaHei","微软雅黑",sans-serif' }}>
    <img src={assetUrl('main-bg.png')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15 blur-sm" draggable={false} /><div className="absolute inset-0 bg-[linear-gradient(105deg,rgba(4,8,13,.99),rgba(12,23,34,.94),rgba(4,8,13,.99))]" />
    <div className="relative z-10 mx-auto grid min-h-screen max-w-6xl grid-rows-[auto_1fr_auto] px-4 py-5 sm:px-8">
      <header className="border-b border-[#c3a45e]/25 pb-5"><p className="text-xs tracking-[.3em] text-[#a68c53]">CUSTOM OPENING</p><div className="mt-2 flex flex-wrap items-end gap-3"><h1 className="text-2xl text-[#efd487]">自定义开局</h1><span className="text-sm text-white/35">{scenario?.名称}</span><span className="ml-auto text-xs text-white/35">{status}</span></div><div className="mt-5 grid grid-cols-4 gap-1">{[1,2,3,4].map((step) => <button key={step} type="button" onClick={() => patchDraft({ step })} className={cn('min-h-10 border-b-2 text-xs', draft.step === step ? 'border-[#d0b36b] bg-[#142237] text-[#f0d58f]' : 'border-white/8 text-white/35')}>{step}. {['身份','归属','能力','正文'][step - 1]}</button>)}</div></header>
      <main className="grid place-items-center py-8"><section className="w-full max-w-3xl border border-white/10 bg-[#0a121e]/92 p-5 sm:p-8"><p className="text-xs tracking-[.24em] text-[#9d8554]">STEP {draft.step} / 4</p><h2 className="mt-2 text-xl text-white">{stepTitle}</h2>
        <div className="mt-7 space-y-6">
          {draft.step === 1 && <><label className="block text-sm text-white/55">姓名<input aria-label="自定义姓名" value={draft.name} onChange={(event) => patchDraft({ name: event.target.value })} maxLength={12} className="mt-2 min-h-12 w-full border border-white/12 bg-[#050b13] px-4 text-white outline-none focus:border-[#c3a45e]/60" /></label><div className="grid grid-cols-2 gap-3">{(['男','女'] as const).map((gender) => <button key={gender} type="button" onClick={() => patchDraft({ gender })} className={cn('min-h-12 border', draft.gender === gender ? 'border-[#c3a45e] bg-[#17283d] text-[#f0d58f]' : 'border-white/10')}>{gender}</button>)}</div><label className="block text-sm text-white/55">年龄<input aria-label="自定义年龄" type="number" min={16} max={80} value={draft.age} onChange={(event) => patchDraft({ age: Number(event.target.value) })} className="mt-2 min-h-12 w-full border border-white/12 bg-[#050b13] px-4 text-white" /></label></>}
          {draft.step === 2 && <><div className="grid grid-cols-2 gap-3">{(['在野','仕官'] as const).map((service) => <button key={service} type="button" onClick={() => patchDraft({ service, force: service === '在野' ? '' : draft.force || forces[0]?.名称 || '', city: '' })} className={cn('min-h-14 border', draft.service === service ? 'border-[#c3a45e] bg-[#17283d] text-[#f0d58f]' : 'border-white/10')}>{service}</button>)}</div>{draft.service === '仕官' && <label className="block text-sm text-white/55">效力势力<select aria-label="自定义效力势力" value={draft.force} onChange={(event) => patchDraft({ force: event.target.value, city: '' })} className="mt-2 min-h-12 w-full border border-white/12 bg-[#050b13] px-4 text-white">{forces.map((item) => <option key={item.名称}>{item.名称}</option>)}</select></label>}<label className="block text-sm text-white/55">开局地点<select aria-label="自定义开局地点" value={finalCity} onChange={(event) => patchDraft({ city: event.target.value })} className="mt-2 min-h-12 w-full border border-white/12 bg-[#050b13] px-4 text-white">{cities.map((city) => <option key={city}>{city}</option>)}</select></label></>}
          {draft.step === 3 && <><div className="grid gap-2 sm:grid-cols-5">{(Object.keys(CUSTOM_ARCHETYPE_STATS) as CustomOpeningDraft['archetype'][]).map((item) => <button key={item} type="button" onClick={() => patchDraft({ archetype: item })} className={cn('min-h-14 border text-sm', draft.archetype === item ? 'border-[#c3a45e] bg-[#17283d] text-[#f0d58f]' : 'border-white/10')}>{item}</button>)}</div><div className="grid grid-cols-5 gap-px bg-white/10">{Object.entries(CUSTOM_ARCHETYPE_STATS[draft.archetype]).map(([name,value]) => <div key={name} className="bg-[#07101a] p-3 text-center"><span className="block text-xs text-white/35">{name}</span><strong className="text-xl text-[#f0d58f]">{value}</strong></div>)}</div><label className="block text-sm text-white/55">主义<select aria-label="自定义主义" value={draft.ideology} onChange={(event) => patchDraft({ ideology: event.target.value as CustomOpeningDraft['ideology'] })} className="mt-2 min-h-12 w-full border border-white/12 bg-[#050b13] px-4 text-white">{PRINCIPLES.map((item) => <option key={item}>{item}</option>)}</select></label></>}
          {draft.step === 4 && <label className="block text-sm text-white/55">你为何来到这里，此刻准备做什么<textarea aria-label="自定义开场正文" value={draft.openingBody} onChange={(event) => patchDraft({ openingBody: event.target.value })} maxLength={1200} rows={9} placeholder="例如：黄巾烽烟已近，我携家传长枪来到邺城，希望投军平乱……" className="mt-2 w-full resize-none border border-white/12 bg-[#050b13] p-4 leading-7 text-white outline-none focus:border-[#c3a45e]/60" /><span className="mt-1 block text-right text-xs text-white/25">{draft.openingBody.length} / 1200</span></label>}
        </div>{error && <p role="alert" className="mt-5 border border-[#8f352d] bg-[#2b1515] px-3 py-2 text-sm text-[#efab9d]">{error}</p>}</section></main>
      <footer className="flex items-center justify-between border-t border-[#c3a45e]/20 pt-4"><button type="button" onClick={draft.step === 1 ? onBack : () => patchDraft({ step: draft.step - 1 })} className="min-h-11 border border-white/12 px-5 text-sm text-white/65">← {draft.step === 1 ? '返回身份选择' : '上一步'}</button><button type="button" onClick={next} className="min-h-11 bg-[#b4934d] px-6 font-semibold text-[#07101a]">{draft.step === 4 ? '预览开局' : '下一步 →'}</button></footer>
    </div>
    {preview && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"><section role="dialog" aria-modal="true" aria-label="开局预览" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[#c3a45e]/40 bg-[#08111c] p-5 sm:p-7"><p className="text-xs tracking-[.24em] text-[#a68c53]">OPENING PREVIEW</p><h2 className="mt-2 text-xl text-white">确认开局内容</h2><dl className="mt-5 grid grid-cols-2 gap-px bg-white/10 text-sm"><div className="bg-[#0c1724] p-3"><dt className="text-white/35">身份</dt><dd className="mt-1">{draft.name} · {draft.archetype}</dd></div><div className="bg-[#0c1724] p-3"><dt className="text-white/35">起点</dt><dd className="mt-1">{draft.service === '仕官' ? draft.force : '在野'} · {finalCity}</dd></div></dl><pre className="mt-5 whitespace-pre-wrap border border-white/10 bg-[#050a11] p-4 font-sans text-sm leading-7 text-white/70">{openingText}</pre>{error && <p role="alert" className="mt-4 text-sm text-[#efab9d]">{error}</p>}<div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setPreview(false)} className="min-h-11 border border-white/12 px-5">返回修改</button><button type="button" onClick={() => void start()} disabled={isStarting} className="min-h-11 bg-[#b4934d] px-6 font-semibold text-[#07101a] disabled:opacity-50">{isStarting ? '建档中…' : '确认并开始'}</button></div></section></div>}
  </div>;
}

// 开局向导第三步（君主线）：选君主 -> 查看页（立绘+资料标签页）
function LordSelectScreen({
  scenarioId,
  onBack,
  onStart,
}: {
  scenarioId: string;
  onBack: () => void;
  onStart: (setup: CharacterSetup) => Promise<void>;
}) {
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);
  const lords = scenario?.势力 ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<'basic' | 'ability'>('basic');
  const [detailPanel, setDetailPanel] = useState<'city' | 'officers' | null>(null);
  const [forceOfficers, setForceOfficers] = useState<OfficerCandidate[]>([]);
  const [archive, setArchive] = useState<CharacterArchive | null>(null);
  const [archiveError, setArchiveError] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const current = lords.find((l) => l.领袖 === selected);

  useEffect(() => {
    let cancelled = false;
    if (!current) { setForceOfficers([]); return () => { cancelled = true; }; }
    import('@/content/san14OpeningCandidates').then(({ listSan14OpeningOfficerCandidates }) => {
      if (cancelled) return;
      return listSan14OpeningOfficerCandidates(scenarioId).then((officers) => {
        if (!cancelled) setForceOfficers(officers.filter((officer) => officer.势力 === current.名称));
      });
    }).catch(() => { if (!cancelled) setForceOfficers([]); });
    return () => { cancelled = true; };
  }, [current, scenarioId]);

  useEffect(() => {
    let cancelled = false;
    setArchive(null);
    setArchiveError('');
    if (!selected) return () => { cancelled = true; };

    import('@/content/san14OpeningCandidates')
      .then(({ getSan14CharacterArchive }) => {
        if (cancelled) return;
        return getSan14CharacterArchive(selected).then((result) => {
          if (cancelled) return;
          if (result) setArchive(result);
          else setArchiveError(`未找到 ${selected} 的武将档案。`);
        });
      })
      .catch(() => {
        if (!cancelled) setArchiveError('武将档案加载失败。');
      });

    return () => { cancelled = true; };
  }, [selected]);

  const startGame = async () => {
    if (!current || !scenario || !archive || isStarting) return;
    setIsStarting(true);
    setStartError('');
    const principle = PRINCIPLES.includes(archive.主义 as (typeof PRINCIPLES)[number])
      ? archive.主义 as (typeof PRINCIPLES)[number]
      : '割据';
    const age = Math.min(120, Math.max(18, scenario.年份 - archive.出生));

    try {
      await onStart({
        剧本ID: scenario.id,
        姓名: archive.姓名,
        性别: archive.性别 === '女' ? '女' : '男',
        年龄: age,
        身份类型: '君主',
        阵营: current.名称,
        所在地域: current.据点[0],
        据点: current.据点,
        武将数: current.武将数,
        主义: principle,
        五维: archive.五维,
        初始危机: scenario.简介,
      });
    } catch (error) {
      setStartError(error instanceof Error ? error.message : '开局建档失败。');
      setIsStarting(false);
    }
  };

  // 查看页
  if (current) {
    const asset = getCharacterAsset(current.领袖);
    const rulerAge = archive && scenario ? Math.min(120, Math.max(18, scenario.年份 - archive.出生)) : null;
    return (
      <div className="relative min-h-screen select-none overflow-y-auto pb-28" style={{ fontFamily: '"Microsoft YaHei","微软雅黑",sans-serif' }}>
        <div className="absolute inset-0 pointer-events-none">
          <img src={assetUrl('main-bg.png')} className="h-full w-full object-cover brightness-[0.28] blur-sm" draggable={false} />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(4,8,14,0.96),rgba(7,15,25,0.8)_48%,rgba(3,7,12,0.97))]" />
        </div>
        <div className="relative z-10 mx-auto grid min-h-[calc(100vh-7rem)] max-w-[1480px] grid-cols-1 items-start gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:gap-8 lg:p-10 xl:p-12">
          {/* 左立绘 */}
          <div className="mx-auto w-full max-w-[380px] lg:sticky lg:top-10">
            <div className="relative aspect-[3/4] w-full overflow-hidden border border-[#b99a58]/55 bg-[#07101d] shadow-[0_26px_70px_rgba(0,0,0,0.48)]">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_24%,rgba(85,119,157,0.28),transparent_42%),linear-gradient(180deg,#101f32,#050a12)]" />
              <div className="absolute inset-0 grid place-items-center text-6xl text-[#516175]">{current.领袖[0]}</div>
              <img
                src={portraitUrl(current.领袖)}
                alt={`${current.领袖}立绘`}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: asset.portraitPosition }}
                key={`${current.领袖}-portrait`}
                onError={(event) => { event.currentTarget.style.display = 'none'; }}
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#040911] via-[#07101d]/90 to-transparent px-5 pb-5 pt-24">
                <div className="mb-2 flex items-center gap-3">
                  <span className="grid h-8 w-8 place-items-center border border-[#d8bc79]/65 bg-[#8c2830] text-lg font-semibold text-white">{current.领袖.slice(0, 1)}</span>
                  <h2 className="text-3xl font-semibold text-[#f2f5f8]">{current.领袖}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#d8bc79]/25 pt-3 text-sm text-[#b9c4d0]">
                  <span>{rulerAge ?? '—'}岁</span>
                  <span>{archive?.性别 ?? '—'}</span>
                  <span className="text-[#ddc27f]">君主</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 border-x border-b border-[#b99a58]/35 bg-[#07101d]/95 text-center">
              <button type="button" onClick={() => setDetailPanel('city')} className="border-r border-[#b99a58]/20 px-2 py-3 transition hover:bg-[#13243a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c7aa68]"><div className="text-[11px] text-[#77899d]">本城</div><div className="mt-1 text-sm text-[#e7edf4]">{current.据点[0]}</div></button>
              <button type="button" onClick={() => setDetailPanel('city')} className="border-r border-[#b99a58]/20 px-2 py-3 transition hover:bg-[#13243a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c7aa68]"><div className="text-[11px] text-[#77899d]">城池</div><div className="mt-1 text-sm text-[#e7edf4]">{current.据点.length}</div></button>
              <button type="button" onClick={() => setDetailPanel('officers')} className="px-2 py-3 transition hover:bg-[#13243a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c7aa68]"><div className="text-[11px] text-[#77899d]">武将</div><div className="mt-1 text-sm text-[#e7edf4]">{current.武将数}</div></button>
            </div>
          </div>
          {/* 右资料 */}
          <div className="flex min-w-0 flex-col border border-[#879bb3]/25 bg-[#091321]/95 p-4 shadow-[0_26px_70px_rgba(0,0,0,0.4)] sm:p-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[#b99a58]/25 pb-4">
              <div>
                <div className="mb-1 text-xs tracking-[0.28em] text-[#9c8657]">RULER ARCHIVE</div>
                <h1 className="text-2xl font-semibold text-[#edf2f7] sm:text-3xl">{current.名称}势力</h1>
              </div>
              <span className="text-sm text-[#8fa0b3]">{scenario?.名称}</span>
            </div>
            {/* 标签页 */}
            <div className="mb-4 grid grid-cols-2 border border-[#71849b]/25 bg-[#050b13]" role="tablist" aria-label="君主资料">
              {([['basic', '基本信息'], ['ability', '能力']] as const).map(([t, label]) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn('min-h-12 border-b-2 px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c7aa68]', tab === t ? 'border-[#c7aa68] bg-[#15253a] text-[#f0d58f]' : 'border-transparent text-[#8fa0b3] hover:bg-[#101c2b] hover:text-[#e4ebf2]')}>{label}</button>
              ))}
            </div>
            {/* 标签内容 */}
            <div className="min-h-[28rem] flex-1 overflow-y-auto border border-[#71849b]/20 bg-[#050b13]/75 p-4 sm:p-6">
              {tab === 'basic' ? (
                <div className="space-y-6 text-[#d5dee7]">
                  <div className="grid grid-cols-1 gap-px overflow-hidden border border-[#71849b]/20 bg-[#71849b]/20 sm:grid-cols-2">
                    {[
                      ['姓名', current.领袖], ['身份', '君主'], ['势力', current.名称], ['所在', current.据点[0]],
                      ['生卒', archive ? `${archive.出生}—${archive.死亡}` : '载入中'], ['主义', archive?.主义 ?? '载入中'],
                    ].map(([label, value]) => (
                      <div key={label} className="grid min-h-14 grid-cols-[5rem_1fr] items-center bg-[#0b1624] px-4">
                        <span className="text-sm text-[#7f91a5]">{label}</span><span className="text-[#edf2f7]">{value}</span>
                      </div>
                    ))}
                  </div>
                  <div className="border border-[#71849b]/20 bg-[#0b1624] p-4">
                    <div className="mb-3 text-sm text-[#8fa0b3]">关系</div>
                    {archive ? <RulerRelationList ruler={current.领袖} /> : <p className="text-sm text-white/35">正在读取关系档案…</p>}
                  </div>
                  <div className="border-l-2 border-[#c4a55e] bg-[#0b1624] px-5 py-4">
                    <div className="mb-2 text-xs tracking-[0.24em] text-[#9c8657]">人物概略</div>
                    <p className="text-[15px] leading-7 text-[#c8d2dc]">{current.简介}</p>
                  </div>
                  {archiveError && <p role="alert" className="text-sm text-[#f1b6a9]">{archiveError}</p>}
                </div>
              ) : tab === 'ability' ? (
                <div className="space-y-4">
                  {archive ? <>
                  <div className="flex flex-col gap-6 border border-[#71849b]/20 bg-[#0b1624] p-4 sm:flex-row sm:items-center">
                    <RadarChart stats={archive.五维} />
                    <div className="flex-1 space-y-2">
                      {Object.entries(archive.五维).map(([label, val]) => (
                        <div key={label} className="flex items-center gap-2">
                          <span className="w-10 text-sm text-[#8fa0b3]">{label}</span>
                          <div className="h-2 flex-1 overflow-hidden bg-[#03070c]">
                            <div className="h-full bg-gradient-to-r from-[#345a82] to-[#d0ae62]" style={{ width: `${val}%` }} />
                          </div>
                          <span className="text-[#e8cd80] text-sm w-8 text-right">{val}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="border border-[#71849b]/20 bg-[#0b1624] p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2"><div className="text-sm text-[#8fa0b3]">政策</div><span className="text-xs text-[#d7bd78]">{archive.政策.名} Lv{archive.政策.Lv}</span></div>
                    {(() => { const policy = getPolicyReference(archive.政策.名); return <div className="mt-3 border-l-2 border-[#c9a951] bg-[#07101d] px-3 py-2 text-sm leading-6 text-[#c8d2dc]"><span>{policy?.category ?? '政策'} · {policy?.description ?? '暂无政策说明'}</span>{policy?.levelValues?.[archive.政策.Lv - 1] && <span className="ml-2 text-[#f0d58f]">当前效果 {policy.levelValues[archive.政策.Lv - 1]}</span>}</div>; })()}
                  </div>
                  <div className="border-t border-[#71849b]/20 pt-4">
                    <div className="mb-3 text-sm text-[#8fa0b3]">个性</div>
                    <div className="flex flex-wrap gap-2">
                      {archive.个性.map((item) => <span key={item.名称} title={item.效果描述} className={cn('border px-2 py-1 text-xs', personalityClass(item.颜色))}><span className="mr-1 text-[10px] opacity-70">{item.颜色}</span>{item.名称}</span>)}
                    </div>
                  </div>
                  <div className="border-t border-[#71849b]/20 pt-4">
                    <div className="mb-3 text-sm text-[#8fa0b3]">战法</div>
                    <div className="flex flex-wrap gap-2">
                      <TacticReferenceList tactics={archive.战法} />
                    </div>
                  </div>
                  <div className="border-t border-[#71849b]/20 pt-4">
                    <div className="mb-3 text-sm text-[#8fa0b3]">阵形</div>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {Object.entries(archive.阵型).map(([formation, grade]) => { const reference = getFormationReference(formation); return (
                        <div key={formation} title={reference ? `${reference.type}：${reference.description}` : undefined} className={cn('group relative aspect-square border flex flex-col items-center justify-center text-xs', grade === 'A' || grade === 'B' ? 'border-[#c9a951]/60 text-[#e8cd80] bg-[#c9a951]/10' : 'border-[#6f5a2c]/30 text-[#6b5d48] bg-[#1a1410]/40')}><span>{formation}</span><span className="text-[10px] opacity-70">{grade}</span>{reference && <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-52 -translate-x-1/2 border border-[#b99a58]/45 bg-[#08111c] p-2 text-left text-[11px] leading-5 text-[#c8d2dc] shadow-xl group-hover:block">{reference.type}：{reference.description}</span>}</div>
                      ); })}
                    </div>
                  </div>
                  </> : <p className="text-[#9a8a6e]">武将档案载入中……</p>}
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="fixed bottom-6 left-6 z-20 md:bottom-12 md:left-12">
          <PageTurnButton onClick={() => setSelected(null)} direction="back">← 返回列表</PageTurnButton>
        </div>
        <div className={cn('fixed bottom-6 right-6 z-20 md:bottom-12 md:right-12', (!archive || isStarting) && 'pointer-events-none opacity-50')}>
          <PageTurnButton onClick={startGame} direction="next">{isStarting ? '建档中…' : '开始游戏 →'}</PageTurnButton>
        </div>
        {startError && <p role="alert" className="fixed bottom-24 left-1/2 z-30 -translate-x-1/2 border border-[#a0322a] bg-[#301814] px-4 py-2 text-sm text-[#f1b6a9]">{startError}</p>}
        {detailPanel && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailPanel(null); }}>
          <section role="dialog" aria-modal="true" aria-label={detailPanel === 'city' ? '城池详情' : '武将详情'} className="max-h-[88vh] w-full max-w-3xl overflow-y-auto border border-[#c3a45e]/45 bg-[#08111c] p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4 border-b border-[#71849b]/25 pb-4"><div><div className="text-xs tracking-[.24em] text-[#9c8657]">{detailPanel === 'city' ? 'TERRITORY' : 'ROSTER'}</div><h2 className="mt-1 text-xl text-[#f0d58f]">{detailPanel === 'city' ? `${current.名称}辖下城池` : `${current.领袖}麾下武将`}</h2></div><button type="button" aria-label="关闭详情" onClick={() => setDetailPanel(null)} className="grid size-10 shrink-0 place-items-center border border-white/12 text-white/60 hover:border-[#c5a65d]/60 hover:text-white"><X size={18} /></button></div>
            {detailPanel === 'city' ? <div className="mt-5 grid gap-3 sm:grid-cols-2">{current.据点.map((name) => { const city = getCity(name); return <div key={name} className="border border-white/10 bg-[#0b1624] p-4"><div className="flex items-center gap-2 text-[#f0d58f]"><MapPin size={15} />{name}{name === current.据点[0] && <span className="text-[11px] text-[#d7bd78]">本城</span>}</div><div className="mt-2 grid grid-cols-2 gap-2 text-xs text-[#8fa0b3]"><span>州：{city?.州 ?? '—'}</span><span>地区：{city?.地区 ?? '—'}</span><span>{city?.是关隘 ? '关隘' : city?.是都城 ? '大都市' : '普通城'}</span><span>归属：{city?.归属 || current.名称}</span></div></div>; })}</div> : <div className="mt-5">{forceOfficers.length ? <div className="grid gap-3 sm:grid-cols-2">{forceOfficers.map((officer) => <div key={officer.姓名} className="flex items-center gap-3 border border-white/10 bg-[#0b1624] p-3"><div className="relative grid size-14 shrink-0 place-items-center overflow-hidden border border-white/15 bg-[#07101d] text-xl text-[#8293a7]">{officer.姓名.slice(0, 1)}<img key={`${officer.姓名}-roster`} src={portraitUrl(officer.姓名)} alt={`${officer.姓名}立绘`} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: getCharacterAsset(officer.姓名).portraitPosition }} onError={(event) => { event.currentTarget.style.display = 'none'; }} /></div><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><strong className="truncate text-sm text-[#edf2f7]">{officer.姓名}</strong><span className="text-[11px] text-[#d7bd78]">{officer.都市}</span></div><div className="mt-2 grid grid-cols-5 gap-1 text-center text-[10px] text-[#8495a8]">{Object.entries(officer.五维).map(([key, value]) => <span key={key}><b className="block text-[#d5dee7]">{value}</b>{key.slice(0, 1)}</span>)}</div></div></div>)}</div> : <div className="grid min-h-32 place-items-center border border-white/10 text-sm text-white/35"><Users size={18} className="mb-2" />暂无已整理的势力武将档案</div>}</div>}
          </section>
        </div>}
      </div>
    );
  }

  // 君主列表
  return (
    <div className="relative min-h-screen select-none overflow-y-auto pb-28" style={{ fontFamily: '"Microsoft YaHei","微软雅黑",sans-serif' }}>
      <div className="absolute inset-0 pointer-events-none">
        <img src={assetUrl('main-bg.png')} className="w-full h-full object-cover blur-sm brightness-50" draggable={false} />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 25%, rgba(0,0,0,0.98) 100%)' }} />
      </div>
      <div className="relative z-10 pt-12 text-center">
        <h1 className="text-3xl text-[#e8cd80] tracking-[0.4em] font-semibold">选择君主</h1>
        <p className="text-white/40 text-sm mt-3">{scenario?.名称} · {lords.length}位君主可选</p>
      </div>
      <div className="relative z-10 flex min-h-[calc(100vh-8rem)] items-center justify-center p-6 sm:p-8">
        <div className="flex flex-wrap justify-center gap-6 max-w-[1100px]">
          {lords.map((l) => (
            <button key={l.领袖} type="button" onClick={() => { setSelected(l.领袖); setTab('basic'); setStartError(''); }} className="lord-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8cd80]">
              <div className="relative mb-auto aspect-square w-24 overflow-hidden rounded-full border border-[#b8c9df]/35 bg-[#08101d] shadow-[0_0_24px_rgba(64,111,164,0.18)]">
                <span className="absolute inset-0 grid place-items-center text-2xl text-[#8293aa]">{l.领袖[0]}</span>
                <img
                  src={avatarUrl(l.领袖)}
                  alt={`${l.领袖}头像`}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ objectPosition: getCharacterAsset(l.领袖).avatarPosition }}
                  onError={(event) => { event.currentTarget.style.display = 'none'; }}
                />
              </div>
              <div className="text-xl font-semibold text-[#eef4fb]">{l.领袖}</div>
              <div className="text-sm text-[#a8b7ca]">{l.名称}势力</div>
              <div className="text-xs text-[#d5b66f]">{l.据点.length}城 · {l.武将数}将</div>
            </button>
          ))}
        </div>
      </div>
      <div className="absolute bottom-12 left-12 z-10">
        <PageTurnButton onClick={onBack} direction="back">← 返回</PageTurnButton>
      </div>
    </div>
  );
}

function RulerRelationList({ ruler }: { ruler: string }) {
  const [relations, setRelations] = useState<Array<{ name: string; relation: string }> | null>(null);

  useEffect(() => {
    let cancelled = false;
    setRelations(null);
    import('@/content/san14OpeningCandidates')
      .then(({ listSan14RulerRelations }) => listSan14RulerRelations(ruler))
      .then((items) => { if (!cancelled) setRelations(items); })
      .catch(() => { if (!cancelled) setRelations([]); });
    return () => { cancelled = true; };
  }, [ruler]);

  if (relations === null) return <p className="text-sm text-white/35">正在读取关系档案…</p>;
  if (!relations.length) return <p className="text-sm text-white/35">暂无已整理的特殊关系</p>;
  return <div className="flex flex-wrap gap-3">{relations.map((relation) => <div key={`${relation.relation}-${relation.name}`} className="flex items-center gap-2 border border-white/10 bg-[#07101d] px-2 py-2" title={`${ruler}与${relation.name}为${relation.relation}`}><span className="relative grid size-9 place-items-center overflow-hidden rounded-full border border-white/15 bg-[#15253a] text-xs text-[#8293a7]">{relation.name.slice(0, 1)}<img key={`${relation.name}-avatar`} src={avatarUrl(relation.name)} alt={`${relation.name}头像`} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: getCharacterAsset(relation.name).avatarPosition }} onError={(event) => { event.currentTarget.style.display = 'none'; }} /></span><span className="text-xs text-[#d5dee7]"><strong className="block">与{relation.name}的关系</strong><span className="text-[#d7bd78]">{relation.relation}</span></span></div>)}</div>;
}

// 五维雷达图（SVG，暗金风格）
function RadarChart({ stats }: { stats: { 统率: number; 武力: number; 智力: number; 政治: number; 魅力: number } }) {
  const labels = ['统率', '武力', '智力', '政治', '魅力'];
  const values = [stats.统率, stats.武力, stats.智力, stats.政治, stats.魅力];
  const cx = 80, cy = 80, R = 55;
  const point = (i: number, r: number) => { const a = (-90 + i * 72) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const polygon = values.map((v, i) => point(i, (v / 100) * R)).map((p) => p.join(',')).join(' ');
  const grid = [0.25, 0.5, 0.75, 1].map((s) => values.map((_, i) => point(i, s * R)).map((p) => p.join(',')).join(' '));
  return (
    <svg viewBox="0 0 160 160" className="w-36 h-36 shrink-0">
      {grid.map((g, i) => <polygon key={i} points={g} fill="none" stroke="#6f5a2c" strokeWidth="0.5" opacity="0.6" />)}
      <polygon points={polygon} fill="rgba(201,169,81,0.25)" stroke="#c9a951" strokeWidth="1.5" />
      {labels.map((l, i) => { const [x, y] = point(i, R + 12); return <text key={i} x={x} y={y} fontSize="9" fill="#d4c4a8" textAnchor="middle" dominantBaseline="middle">{l}</text>; })}
    </svg>
  );
}

export default App;
