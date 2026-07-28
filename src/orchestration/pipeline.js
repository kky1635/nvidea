import fs from 'node:fs';
import path from 'node:path';
import { findCli, parseClaudeResult, runCli } from './cli-runner.js';
import { buildClaudeTaskPrompt, buildCodexTaskPrompt, buildNvidiaTaskPrompt, normalizeTask } from './prompts.js';
import { buildClaudeCliArgs, buildCodexCliArgs, normalizeTriadRuntime } from './runtime-options.js';

const safeProjectPath = (value) => {
  const resolved = path.resolve(String(value || process.cwd()));
  if (!fs.existsSync(resolved)) throw new Error(`프로젝트 경로가 존재하지 않습니다: ${resolved}`);
  if (!fs.statSync(resolved).isDirectory()) throw new Error('프로젝트 경로는 폴더여야 합니다.');
  return resolved;
};

const summarizeCli = (name, result) => ({
  name,
  ok: result.ok,
  status: result.ok ? 'ready' : 'blocked',
  message: result.ok ? `${name} 설치 및 로그인 확인 완료` : result.stderr || result.error || `${name} 실행 실패`,
});

export const runCliDiagnostics = async (cwd = process.cwd()) => {
  const projectPath = safeProjectPath(cwd);
  const [claude, codex] = await Promise.all([
    runCli({ command: findCli('claude'), args: ['auth', 'status'], cwd: projectPath, timeoutMs: 30000 }),
    runCli({ command: findCli('codex'), args: ['login', 'status'], cwd: projectPath, timeoutMs: 30000 }),
  ]);

  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim();
  return {
    ok: claude.ok && codex.ok && Boolean(nvidiaKey?.startsWith('nvapi-')),
    providers: [
      {
        name: 'NVIDIA',
        ok: Boolean(nvidiaKey?.startsWith('nvapi-')),
        status: nvidiaKey?.startsWith('nvapi-') ? 'ready' : 'blocked',
        message: nvidiaKey?.startsWith('nvapi-') ? 'NVIDIA 키 형식 확인 완료' : '.env에 NVIDIA_API_KEY 설정 필요',
      },
      summarizeCli('Claude Code', claude),
      summarizeCli('Codex', codex),
    ],
  };
};

export const createWorkflowPreview = ({ task, projectPath, runtime: runtimeValue }) => {
  const safeTask = normalizeTask(task);
  if (!safeTask) throw new Error('작업 내용을 입력하세요.');
  const cwd = safeProjectPath(projectPath);
  const runtime = normalizeTriadRuntime(runtimeValue);
  return {
    projectPath: cwd,
    runtime,
    stages: [
      { id: 'nvidia', title: 'NVIDIA 초안', mode: 'read-only', prompt: buildNvidiaTaskPrompt({ task: safeTask, projectPath: cwd }) },
      { id: 'claude', title: 'Claude Code 설계 검토', mode: 'plan', prompt: buildClaudeTaskPrompt({ task: safeTask, projectPath: cwd, nvidiaDraft: '[NVIDIA 단계 결과]' }) },
      { id: 'codex', title: 'Codex 구현 및 테스트', mode: 'workspace-write', prompt: buildCodexTaskPrompt({ task: safeTask, claudePlan: '[Claude Code 단계 결과]' }) },
      { id: 'verify', title: '검증 게이트', mode: 'evidence-only', prompt: '정적 검사, 테스트, 빌드, 로그인, 외부 업무 흐름을 각각 판정' },
    ],
  };
};

export const runClaudeReview = async ({ task, projectPath, nvidiaDraft, runtime }) => {
  const cwd = safeProjectPath(projectPath);
  const prompt = buildClaudeTaskPrompt({ task, projectPath: cwd, nvidiaDraft });
  const result = await runCli({
    command: findCli('claude'),
    args: buildClaudeCliArgs(runtime),
    cwd,
    input: prompt,
  });
  return { ...result, text: parseClaudeResult(result.stdout) };
};

export const runCodexImplementation = async ({ task, projectPath, claudePlan, runtime }) => {
  const cwd = safeProjectPath(projectPath);
  const prompt = buildCodexTaskPrompt({ task, claudePlan });
  return runCli({
    command: findCli('codex'),
    args: buildCodexCliArgs(runtime),
    cwd,
    input: prompt,
    timeoutMs: 600000,
  });
};
