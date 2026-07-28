import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkflowPreview } from '../src/orchestration/pipeline.js';
import { buildClaudeTaskPrompt, buildCodexTaskPrompt, normalizeTask } from '../src/orchestration/prompts.js';
import {
  buildClaudeCliArgs,
  buildCodexCliArgs,
  normalizeTriadRuntime,
} from '../src/orchestration/runtime-options.js';

test('task input is trimmed and bounded', () => {
  assert.equal(normalizeTask('  hello  '), 'hello');
  assert.equal(normalizeTask('a'.repeat(13000)).length, 12000);
});

test('workflow preview keeps dangerous actions behind explicit stages', () => {
  const preview = createWorkflowPreview({ task: '로그인 오류를 수정해줘', projectPath: process.cwd() });
  assert.deepEqual(preview.stages.map((stage) => stage.mode), ['read-only', 'plan', 'workspace-write', 'evidence-only']);
});

test('handoff prompts keep task and evidence boundaries', () => {
  const claude = buildClaudeTaskPrompt({ task: '버그 수정', projectPath: 'D:\\repo', nvidiaDraft: '초안' });
  const codex = buildCodexTaskPrompt({ task: '버그 수정', claudePlan: '검토 계획' });
  assert.match(claude, /파일 수정과 외부 작업은 하지 않는다/);
  assert.match(codex, /배포, 게시, 삭제, 결제는 하지 않는다/);
});

test('provider runtime settings are normalized before CLI execution', () => {
  const runtime = normalizeTriadRuntime({
    nvidiaModel: '  custom/model  ',
    claudeModel: 'opus',
    claudeEffort: 'max',
    codexModel: 'gpt-5.6',
    codexEffort: 'xhigh',
    codexSpeed: 'fast',
  });

  assert.equal(runtime.nvidiaModel, 'custom/model');
  assert.deepEqual(buildClaudeCliArgs(runtime).slice(-4), ['--model', 'opus', '--effort', 'max']);
  const codexArgs = buildCodexCliArgs(runtime);
  assert.ok(codexArgs.includes('gpt-5.6'));
  assert.ok(codexArgs.includes('model_reasoning_effort="xhigh"'));
  assert.ok(codexArgs.includes('service_tier="fast"'));
  assert.equal(codexArgs.at(-1), '-');
});

test('invalid provider choices fall back to safe defaults', () => {
  const runtime = normalizeTriadRuntime({
    claudeModel: '--dangerous',
    claudeEffort: 'impossible',
    codexSpeed: 'free-turbo',
  });
  assert.equal(runtime.claudeModel, 'default');
  assert.equal(runtime.claudeEffort, 'high');
  assert.equal(runtime.codexSpeed, 'standard');
});
