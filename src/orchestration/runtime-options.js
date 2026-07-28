export const DEFAULT_TRIAD_RUNTIME = Object.freeze({
  nvidiaModel: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  nvidiaPreset: 'balanced',
  claudeModel: 'default',
  claudeEffort: 'high',
  codexModel: 'default',
  codexEffort: 'high',
  codexSpeed: 'standard',
});

export const TRIAD_OPTIONS = Object.freeze({
  nvidiaPresets: [
    { value: 'fast', label: '빠르게', description: '짧은 초안, 낮은 지연시간' },
    { value: 'balanced', label: '균형', description: '일반 개발 계획용 기본값' },
    { value: 'deep', label: '깊게', description: '긴 초안과 세부 위험 분석' },
  ],
  claudeModels: [
    { value: 'default', label: '자동 선택' },
    { value: 'fable', label: 'Fable · 빠른 작업' },
    { value: 'sonnet', label: 'Sonnet · 균형' },
    { value: 'opus', label: 'Opus · 복잡한 설계' },
  ],
  claudeEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  codexModels: [
    { value: 'default', label: '자동 선택' },
    { value: 'gpt-5.6-terra', label: 'GPT-5.6 Terra · 빠른 탐색' },
    { value: 'gpt-5.6', label: 'GPT-5.6 · 복잡한 구현' },
    { value: 'gpt-5.4', label: 'GPT-5.4 · 호환 작업' },
    { value: 'gpt-5.3-codex-spark', label: 'Codex Spark · 초고속 (지원 계정)' },
  ],
  codexEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
  codexSpeeds: [
    { value: 'standard', label: '표준 · 기본 크레딧' },
    { value: 'fast', label: '빠른 모드 · 추가 크레딧 사용' },
  ],
});

const allowedValues = (items) => new Set(items.map((item) => typeof item === 'string' ? item : item.value));

const normalizeChoice = (value, allowed, fallback) => allowed.has(value) ? value : fallback;

export const normalizeTriadRuntime = (value = {}) => {
  const input = value && typeof value === 'object' ? value : {};
  const nvidiaModel = String(input.nvidiaModel || DEFAULT_TRIAD_RUNTIME.nvidiaModel).trim();

  return {
    nvidiaModel: nvidiaModel.slice(0, 200) || DEFAULT_TRIAD_RUNTIME.nvidiaModel,
    nvidiaPreset: normalizeChoice(input.nvidiaPreset, allowedValues(TRIAD_OPTIONS.nvidiaPresets), DEFAULT_TRIAD_RUNTIME.nvidiaPreset),
    claudeModel: normalizeChoice(input.claudeModel, allowedValues(TRIAD_OPTIONS.claudeModels), DEFAULT_TRIAD_RUNTIME.claudeModel),
    claudeEffort: normalizeChoice(input.claudeEffort, allowedValues(TRIAD_OPTIONS.claudeEfforts), DEFAULT_TRIAD_RUNTIME.claudeEffort),
    codexModel: normalizeChoice(input.codexModel, allowedValues(TRIAD_OPTIONS.codexModels), DEFAULT_TRIAD_RUNTIME.codexModel),
    codexEffort: normalizeChoice(input.codexEffort, allowedValues(TRIAD_OPTIONS.codexEfforts), DEFAULT_TRIAD_RUNTIME.codexEffort),
    codexSpeed: normalizeChoice(input.codexSpeed, allowedValues(TRIAD_OPTIONS.codexSpeeds), DEFAULT_TRIAD_RUNTIME.codexSpeed),
  };
};

export const NVIDIA_PRESET_VALUES = Object.freeze({
  fast: { maxTokens: 900, temperature: 0.35, topP: 0.9 },
  balanced: { maxTokens: 1800, temperature: 0.4, topP: 0.92 },
  deep: { maxTokens: 3200, temperature: 0.25, topP: 0.9 },
});

export const buildClaudeCliArgs = (runtimeValue) => {
  const runtime = normalizeTriadRuntime(runtimeValue);
  const args = ['-p', '--output-format', 'json', '--permission-mode', 'plan', '--tools', 'Read,Glob,Grep'];
  if (runtime.claudeModel !== 'default') args.push('--model', runtime.claudeModel);
  args.push('--effort', runtime.claudeEffort);
  return args;
};

export const buildCodexCliArgs = (runtimeValue) => {
  const runtime = normalizeTriadRuntime(runtimeValue);
  const args = ['exec', '--ignore-user-config', '--json', '--sandbox', 'workspace-write'];
  if (runtime.codexModel !== 'default') args.push('--model', runtime.codexModel);
  args.push('-c', `model_reasoning_effort="${runtime.codexEffort}"`);
  if (runtime.codexSpeed === 'fast') {
    args.push('-c', 'features.fast_mode=true', '-c', 'service_tier="fast"');
  }
  args.push('-');
  return args;
};

