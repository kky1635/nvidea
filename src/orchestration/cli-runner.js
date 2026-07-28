import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const isWindows = process.platform === 'win32';

const commandCandidates = (name) => {
  if (!isWindows) return [name];
  const npmRoot = process.env.APPDATA ? path.join(process.env.APPDATA, 'npm') : null;
  const native = npmRoot && name === 'claude'
    ? path.join(npmRoot, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')
    : npmRoot && name === 'codex'
      ? path.join(npmRoot, 'node_modules', '@openai', 'codex', 'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe')
      : null;
  const npmBin = npmRoot ? path.join(npmRoot, `${name}.cmd`) : null;
  return [native, npmBin, `${name}.cmd`].filter(Boolean);
};

export const findCli = (name) => {
  const local = commandCandidates(name).find((candidate) => path.isAbsolute(candidate) && fs.existsSync(candidate));
  return local || commandCandidates(name).at(-1);
};

const buildSpawnSpec = (command, args) => {
  if (!isWindows || !command.toLowerCase().endsWith('.cmd')) {
    return { executable: command, args };
  }

  // Only fixed internal flags are passed here; user prompts always travel over
  // stdin and project paths are supplied through spawn's cwd option.
  const commandLine = ['call', command, ...args].join(' ');
  return {
    executable: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', commandLine],
  };
};

export const runCli = ({ command, args = [], cwd, input = '', timeoutMs = 180000 }) =>
  new Promise((resolve) => {
    const spec = buildSpawnSpec(command, args);
    const child = spawn(spec.executable, spec.args, {
      cwd,
      windowsHide: true,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, code: null, stdout, stderr, error: error.message, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        ok: code === 0 && !timedOut,
        code,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        error: timedOut ? '요청 시간이 초과되었습니다.' : '',
        timedOut,
      });
    });

    if (input) child.stdin.write(input);
    child.stdin.end();
  });

export const parseClaudeResult = (raw) => {
  try {
    const parsed = JSON.parse(raw);
    return parsed.result || parsed.text || raw;
  } catch {
    return raw;
  }
};
