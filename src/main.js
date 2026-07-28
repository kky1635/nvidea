import { app, BrowserWindow, Menu, ipcMain } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import { fork } from 'node:child_process';
import started from 'electron-squirrel-startup';
import dotenv from 'dotenv';
import {
  createWorkflowPreview,
  runCliDiagnostics,
  runClaudeReview,
  runCodexImplementation,
} from './orchestration/pipeline.js';
import { buildNvidiaTaskPrompt } from './orchestration/prompts.js';
import { NVIDIA_PRESET_VALUES, normalizeTriadRuntime } from './orchestration/runtime-options.js';

dotenv.config({
  path: path.join(process.cwd(), '.env'),
});

if (started) {
  app.quit();
}

const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_MODELS_URL = 'https://integrate.api.nvidia.com/v1/models';
const NVIDIA_IMAGE_URL =
  'https://ai.api.nvidia.com/v1/genai/stabilityai/stable-diffusion-xl';
const NVIDIA_VIDEO_URL =
  'https://ai.api.nvidia.com/v1/genai/stabilityai/stable-video-diffusion';

let browserWorker = null;
let browserRequestId = 1;
const browserPendingRequests = new Map();
const activeNvidiaRequests = new Map();

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 1000,
    minHeight: 700,
    title: 'ARION AI Desktop',
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  Menu.setApplicationMenu(null);

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`)
    );
  }
};

const maskApiKey = (key) => {
  if (!key) return '없음';

  const trimmed = key.trim();

  if (trimmed.length <= 14) {
    return `${trimmed.slice(0, 6)}...`;
  }

  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
};

const getNvidiaApiKey = () => {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();

  if (!apiKey) {
    throw new Error('.env 파일에 NVIDIA_API_KEY가 없습니다.');
  }

  if (!apiKey.startsWith('nvapi-')) {
    throw new Error('NVIDIA_API_KEY는 nvapi- 로 시작해야 합니다.');
  }

  return apiKey;
};

const buildPrompt = ({ messages, mode }) => {
  const userText = messages
    .map((message) => message.content)
    .join('\n\n');

  return `
너는 ARION AI Desktop의 AI 어시스턴트다.

사용자는 한국어로 작업한다.
답변 원칙:
- 한국어로 답변한다.
- 바로 실행할 수 있게 답변한다.
- 코딩 답변은 파일명, 수정 위치, 교체 코드를 명확히 알려준다.
- 불확실하면 추측하지 말고 확인해야 할 내용을 말한다.
- 사용자의 승인 없이 파일을 수정하라고 지시하지 않는다.

현재 기능 모드: ${mode || 'chat'}

사용자 요청:
${userText}
`;
};

const parseNvidiaResponse = (rawText) => {
  if (!rawText) {
    throw new Error('NVIDIA API 응답이 비어 있습니다.');
  }

  const data = JSON.parse(rawText);

  const messageContent = data?.choices?.[0]?.message?.content;
  const deltaContent = data?.choices?.[0]?.delta?.content;
  const reasoningContent = data?.choices?.[0]?.message?.reasoning_content;

  if (messageContent) return messageContent;
  if (deltaContent) return deltaContent;
  if (reasoningContent) return reasoningContent;

  return JSON.stringify(data, null, 2);
};

const requestNvidiaJson = async (url, body, timeoutMs = 120000) => {
  const apiKey = getNvidiaApiKey();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const rawText = await response.text();

    if (!response.ok) {
      throw new Error(`NVIDIA API ${response.status}: ${rawText || '응답 없음'}`);
    }

    return JSON.parse(rawText);
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('NVIDIA 미디어 요청 시간이 초과되었습니다.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
};

const listNvidiaModels = async () => {
  const apiKey = getNvidiaApiKey();
  const response = await fetch(NVIDIA_MODELS_URL, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
  });
  const rawText = await response.text();
  if (!response.ok) throw new Error(`NVIDIA 모델 조회 ${response.status}: ${rawText || '응답 없음'}`);
  const data = JSON.parse(rawText);
  return (data?.data || [])
    .map((model) => String(model?.id || '').trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
};

const extractArtifactDataUrl = (data, mimeType) => {
  const artifact = data?.artifacts?.[0] || data?.data?.[0] || data?.output?.[0];
  const base64 = artifact?.base64 || artifact?.b64_json || artifact?.content;

  if (!base64) throw new Error('NVIDIA 응답에서 생성 결과를 찾지 못했습니다.');
  return base64.startsWith('data:') ? base64 : `data:${mimeType};base64,${base64}`;
};

const requestNvidia = async ({
  model,
  messages,
  mode,
  maxTokens = 2048,
  temperature = 0.7,
  topP = 0.95,
  requestController,
}) => {
  const apiKey = getNvidiaApiKey();
  const prompt = buildPrompt({ messages, mode });

  const controller = requestController || new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 90000);

  const body = {
    model,
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
    temperature,
    top_p: topP,
    max_tokens: maxTokens,
    stream: false,
  };

  try {
    const response = await fetch(NVIDIA_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const rawText = await response.text();

    if (!response.ok) {
      let detail = rawText || '응답 본문 없음';

      try {
        const json = JSON.parse(rawText);
        detail =
          json?.detail ||
          json?.message ||
          json?.error?.message ||
          JSON.stringify(json, null, 2);
      } catch {
        detail = rawText || '응답 본문 없음';
      }

      throw new Error(
        [
          `Status: ${response.status}`,
          `Model: ${model}`,
          `NVIDIA 응답: ${detail}`,
        ].join('\n')
      );
    }

    return parseNvidiaResponse(rawText);
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('NVIDIA API 응답 시간이 너무 오래 걸려 요청을 중단했습니다.');
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
};

const getBrowserWorkerPath = () => {
  return path.join(process.cwd(), 'src', 'browserWorker.cjs');
};

const ensureBrowserWorker = () => {
  if (browserWorker && !browserWorker.killed && browserWorker.connected) {
    return browserWorker;
  }

  const workerPath = getBrowserWorkerPath();

  if (!fs.existsSync(workerPath)) {
    throw new Error(`브라우저 worker 파일이 없습니다: ${workerPath}`);
  }

  browserWorker = fork(workerPath, [], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
    },
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
  });

  browserWorker.stdout?.on('data', (data) => {
    console.log('[browserWorker]', data.toString());
  });

  browserWorker.stderr?.on('data', (data) => {
    console.error('[browserWorker ERROR]', data.toString());
  });

  browserWorker.on('message', (message) => {
    if (!message || !message.id) return;

    const pending = browserPendingRequests.get(message.id);

    if (!pending) return;

    clearTimeout(pending.timeoutId);
    browserPendingRequests.delete(message.id);

    pending.resolve(message.result);
  });

  browserWorker.on('exit', () => {
    browserWorker = null;

    for (const [, pending] of browserPendingRequests) {
      clearTimeout(pending.timeoutId);
      pending.resolve({
        ok: false,
        error: '브라우저 worker가 종료되었습니다.',
      });
    }

    browserPendingRequests.clear();
  });

  return browserWorker;
};

const sendBrowserCommand = async (type, payload = {}, timeoutMs = 60000) => {
  let worker;

  try {
    worker = ensureBrowserWorker();
  } catch (error) {
    return {
      ok: false,
      error: error.message || String(error),
    };
  }

  const id = browserRequestId++;

  return new Promise((resolve) => {
    const timeoutId = setTimeout(() => {
      browserPendingRequests.delete(id);

      resolve({
        ok: false,
        error: `브라우저 명령 시간이 초과되었습니다: ${type}`,
      });
    }, timeoutMs);

    browserPendingRequests.set(id, {
      resolve,
      timeoutId,
    });

    try {
      worker.send({
        id,
        type,
        payload,
      });
    } catch (error) {
      clearTimeout(timeoutId);
      browserPendingRequests.delete(id);

      resolve({
        ok: false,
        error: error.message || String(error),
      });
    }
  });
};

const shutdownBrowserWorker = async () => {
  if (!browserWorker) return;

  try {
    await sendBrowserCommand('shutdown', {}, 5000);
  } catch {
    // ignore
  }

  try {
    browserWorker.kill();
  } catch {
    // ignore
  }

  browserWorker = null;
};

const safeFileExists = (relativePath) => {
  return fs.existsSync(path.join(process.cwd(), relativePath));
};

const readPackageJson = async () => {
  const packagePath = path.join(process.cwd(), 'package.json');
  const raw = await fsp.readFile(packagePath, 'utf-8');
  return JSON.parse(raw);
};

const makeCheck = ({ label, ok, risk, message, value = '' }) => {
  return {
    label,
    status: ok ? 'pass' : 'fail',
    risk,
    message,
    value,
  };
};

const detectDirectPlaywrightImport = async () => {
  const mainPath = path.join(process.cwd(), 'src', 'main.js');
  const source = await fsp.readFile(mainPath, 'utf-8');

  const word = 'play' + 'wright';

  const patterns = [
    `from '${word}'`,
    `from "${word}"`,
    `require('${word}')`,
    `require("${word}")`,
  ];

  return patterns.some((pattern) => source.includes(pattern));
};

const runAppDiagnostics = async () => {
  try {
    const checks = [];

    const files = [
      'package.json',
      '.env',
      'src/main.js',
      'src/preload.js',
      'src/renderer.js',
      'src/modelOptions.js',
      'src/browserWorker.cjs',
    ];

    files.forEach((file) => {
      const exists = safeFileExists(file);

      checks.push(
        makeCheck({
          label: `${file} 확인`,
          ok: exists,
          risk: exists ? '낮음' : '높음',
          message: exists ? `${file} 파일이 있습니다.` : `${file} 파일이 없습니다.`,
          value: file,
        })
      );
    });

    try {
      const packageInfo = await readPackageJson();

      checks.push(
        makeCheck({
          label: '프로젝트 이름 확인',
          ok: true,
          risk: '낮음',
          message: `프로젝트 이름: ${packageInfo.name || '알 수 없음'}`,
          value: packageInfo.name || '',
        })
      );
    } catch (error) {
      checks.push(
        makeCheck({
          label: 'package.json 읽기',
          ok: false,
          risk: '높음',
          message: error.message,
        })
      );
    }

    const apiKey = process.env.NVIDIA_API_KEY?.trim();

    checks.push(
      makeCheck({
        label: 'NVIDIA_API_KEY 형식',
        ok: Boolean(apiKey && apiKey.startsWith('nvapi-')),
        risk: apiKey && apiKey.startsWith('nvapi-') ? '낮음' : '높음',
        message: apiKey
          ? `API Key 감지됨: ${maskApiKey(apiKey)}`
          : 'NVIDIA_API_KEY가 없습니다.',
        value: apiKey ? maskApiKey(apiKey) : '없음',
      })
    );

    try {
      const hasDirectImport = await detectDirectPlaywrightImport();

      checks.push(
        makeCheck({
          label: 'Playwright 직접 import 확인',
          ok: !hasDirectImport,
          risk: hasDirectImport ? '높음' : '낮음',
          message: hasDirectImport
            ? 'src/main.js에서 Playwright 직접 import가 발견되었습니다.'
            : 'src/main.js에서 Playwright 직접 import가 발견되지 않았습니다.',
          value: hasDirectImport ? 'direct-import' : 'worker-separated',
        })
      );
    } catch (error) {
      checks.push(
        makeCheck({
          label: 'main.js 분석',
          ok: false,
          risk: '중간',
          message: error.message,
        })
      );
    }

    const failedCount = checks.filter((check) => check.status === 'fail').length;

    return {
      ok: failedCount === 0,
      title: '앱 상태 점검',
      summary:
        failedCount === 0
          ? '앱 기본 상태가 정상입니다.'
          : '확인이 필요한 항목이 있습니다.',
      checks,
    };
  } catch (error) {
    return {
      ok: false,
      title: '앱 상태 점검',
      summary: '앱 상태 점검 중 오류가 발생했습니다.',
      error: error.message || String(error),
    };
  }
};

const runNvidiaDiagnostics = async () => {
  try {
    const apiKey = process.env.NVIDIA_API_KEY?.trim();
    const chatModel =
      process.env.NVIDIA_CHAT_MODEL ||
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';

    const checks = [
      makeCheck({
        label: 'NVIDIA_API_KEY 존재 확인',
        ok: Boolean(apiKey),
        risk: apiKey ? '낮음' : '높음',
        message: apiKey
          ? `API Key 감지됨: ${maskApiKey(apiKey)}`
          : '.env에 NVIDIA_API_KEY가 없습니다.',
        value: apiKey ? maskApiKey(apiKey) : '없음',
      }),
      makeCheck({
        label: 'NVIDIA_API_KEY 접두어 확인',
        ok: Boolean(apiKey && apiKey.startsWith('nvapi-')),
        risk: apiKey && apiKey.startsWith('nvapi-') ? '낮음' : '높음',
        message:
          apiKey && apiKey.startsWith('nvapi-')
            ? 'API Key 형식이 올바릅니다.'
            : 'API Key는 nvapi- 로 시작해야 합니다.',
        value: apiKey ? maskApiKey(apiKey) : '없음',
      }),
      makeCheck({
        label: '현재 대화 모델 확인',
        ok: Boolean(chatModel),
        risk: '낮음',
        message: `현재 대화 모델: ${chatModel}`,
        value: chatModel,
      }),
    ];

    return {
      ok: checks.every((check) => check.status === 'pass'),
      title: 'NVIDIA 연결 점검',
      summary:
        '무한 대기를 막기 위해 여기서는 실제 API 호출을 하지 않고 .env 설정만 확인합니다. 실제 연결 테스트는 AI 대화 메뉴에서 진행하세요.',
      checks,
    };
  } catch (error) {
    return {
      ok: false,
      title: 'NVIDIA 연결 점검',
      summary: 'NVIDIA 설정 점검 중 오류가 발생했습니다.',
      error: error.message || String(error),
    };
  }
};

const runBrowserDiagnostics = async () => {
  try {
    const checks = [];

    const workerExists = safeFileExists('src/browserWorker.cjs');

    if (workerExists) {
      const pingResult = await sendBrowserCommand('ping', {}, 10000);

      checks.push(
        makeCheck({
          label: '브라우저 worker 응답 확인',
          ok: Boolean(pingResult?.ok),
          risk: pingResult?.ok ? '낮음' : '높음',
          message: pingResult?.ok
            ? `worker가 정상 응답했습니다. Playwright ${pingResult.version || 'unknown'}`
            : pingResult?.error || '브라우저 worker가 응답하지 않았습니다.',
          value: pingResult?.version || '',
        })
      );
    }

    checks.push(
      makeCheck({
        label: 'browserWorker.cjs 존재 확인',
        ok: workerExists,
        risk: workerExists ? '낮음' : '높음',
        message: workerExists
          ? '브라우저 worker 파일이 있습니다.'
          : 'src/browserWorker.cjs 파일이 없습니다.',
        value: 'src/browserWorker.cjs',
      })
    );

    try {
      const packageInfo = await readPackageJson();

      const hasPlaywright =
        Boolean(packageInfo.dependencies?.playwright) ||
        Boolean(packageInfo.devDependencies?.playwright);

      checks.push(
        makeCheck({
          label: 'Playwright 설치 확인',
          ok: hasPlaywright,
          risk: hasPlaywright ? '낮음' : '높음',
          message: hasPlaywright
            ? `package.json에 playwright가 있습니다.`
            : 'package.json에서 playwright를 찾지 못했습니다.',
          value:
            packageInfo.dependencies?.playwright ||
            packageInfo.devDependencies?.playwright ||
            '없음',
        })
      );
    } catch (error) {
      checks.push(
        makeCheck({
          label: 'package.json 확인',
          ok: false,
          risk: '높음',
          message: error.message,
        })
      );
    }

    try {
      const hasDirectImport = await detectDirectPlaywrightImport();

      checks.push(
        makeCheck({
          label: 'main.js Playwright 분리 확인',
          ok: !hasDirectImport,
          risk: hasDirectImport ? '높음' : '낮음',
          message: hasDirectImport
            ? 'main.js에서 Playwright를 직접 import하고 있습니다.'
            : 'main.js는 Playwright를 직접 import하지 않습니다.',
          value: hasDirectImport ? 'direct-import' : 'worker-separated',
        })
      );
    } catch (error) {
      checks.push(
        makeCheck({
          label: 'main.js 분석',
          ok: false,
          risk: '중간',
          message: error.message,
        })
      );
    }

    return {
      ok: checks.every((check) => check.status === 'pass'),
      title: '브라우저 모듈 점검',
      summary:
        '무한 대기를 막기 위해 자가진단에서는 브라우저 worker를 실행하지 않습니다. 실제 실행은 브라우저 작업 메뉴에서 테스트하세요.',
      checks,
    };
  } catch (error) {
    return {
      ok: false,
      title: '브라우저 모듈 점검',
      summary: '브라우저 모듈 점검 중 오류가 발생했습니다.',
      error: error.message || String(error),
    };
  }
};

const createUpgradePlan = async () => {
  return {
    ok: true,
    title: '업그레이드 계획',
    summary:
      '현재 단계에서는 파일을 자동 수정하지 않고, 안전한 업그레이드 순서만 제안합니다.',
    plan: [
      {
        step: 1,
        title: '자가진단 UI 안정화',
        risk: '낮음',
        files: ['src/renderer.js', 'src/main.js', 'src/preload.js'],
        reason:
          '진단 버튼이 무한 대기하지 않도록 실제 API/브라우저 실행을 제외하고 빠른 로컬 점검만 수행합니다.',
        approvalRequired: true,
      },
      {
        step: 2,
        title: '브라우저 worker 실제 실행 테스트',
        risk: '중간',
        files: ['src/browserWorker.cjs'],
        reason:
          '브라우저 작업 메뉴에서만 Playwright worker를 실행하여 앱 시작 오류와 진단 대기를 방지합니다.',
        approvalRequired: true,
      },
      {
        step: 3,
        title: 'NVIDIA 실제 연결 테스트 분리',
        risk: '중간',
        files: ['src/main.js', 'src/renderer.js'],
        reason:
          '자가진단에서는 .env만 확인하고, 실제 API 호출은 별도의 테스트 버튼으로 분리합니다.',
        approvalRequired: true,
      },
      {
        step: 4,
        title: '진단 결과 카드형 UI 개선',
        risk: '낮음',
        files: ['src/renderer.js', 'src/index.css'],
        reason:
          '현재 JSON 결과를 사람이 보기 좋은 카드형 결과로 바꿉니다.',
        approvalRequired: true,
      },
      {
        step: 5,
        title: '사용자 승인 후 코드 생성 구조',
        risk: '높음',
        files: ['추후 결정'],
        reason:
          'AI가 자기 업그레이드를 제안하더라도, 사용자 승인 전에는 파일을 수정하지 않도록 합니다.',
        approvalRequired: true,
      },
    ],
  };
};

ipcMain.handle('nvidia-chat', async (event, payload) => {
  const requestKey = event.sender.id;
  const controller = new AbortController();

  activeNvidiaRequests.get(requestKey)?.abort();
  activeNvidiaRequests.set(requestKey, controller);

  try {
    const { model, messages, mode } = payload;

    if (!model) {
      throw new Error('선택된 NVIDIA 모델이 없습니다.');
    }

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      throw new Error('전송할 메시지가 없습니다.');
    }

    const text = await requestNvidia({
      model,
      messages,
      mode,
      requestController: controller,
    });

    return {
      ok: true,
      text,
    };
  } catch (error) {
    return {
      ok: false,
      error: error.message || String(error),
    };
  } finally {
    if (activeNvidiaRequests.get(requestKey) === controller) {
      activeNvidiaRequests.delete(requestKey);
    }
  }
});

ipcMain.handle('nvidia-cancel', (event) => {
  const controller = activeNvidiaRequests.get(event.sender.id);

  if (!controller) return { ok: false, message: '취소할 요청이 없습니다.' };

  controller.abort();
  activeNvidiaRequests.delete(event.sender.id);
  return { ok: true, message: 'AI 요청을 취소했습니다.' };
});

ipcMain.handle('nvidia-connection-test', async (_event, payload = {}) => {
  const startedAt = Date.now();

  try {
    const model =
      payload.model ||
      process.env.NVIDIA_CHAT_MODEL ||
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';

    await requestNvidia({
      model,
      mode: 'connection-test',
      maxTokens: 8,
      messages: [{ role: 'user', content: '연결 확인이라고 짧게 답하세요.' }],
    });

    return {
      ok: true,
      model,
      latencyMs: Date.now() - startedAt,
      message: 'NVIDIA API가 정상 응답했습니다.',
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: error.message || String(error),
    };
  }
});

ipcMain.handle('nvidia-image-generate', async (_event, payload) => {
  try {
    const prompt = String(payload?.prompt || '').trim();
    if (!prompt) throw new Error('이미지 설명을 입력하세요.');

    const data = await requestNvidiaJson(NVIDIA_IMAGE_URL, {
      text_prompts: [{ text: prompt, weight: 1 }],
      cfg_scale: 5,
      sampler: 'K_DPM_2_ANCESTRAL',
      samples: 1,
      seed: 0,
      steps: 30,
      width: 1024,
      height: 1024,
    });

    return { ok: true, image: extractArtifactDataUrl(data, 'image/png') };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});

ipcMain.handle('nvidia-image-analyze', async (_event, payload) => {
  try {
    const model = payload?.model || 'meta/llama-3.2-90b-vision-instruct';
    const prompt = String(payload?.prompt || '이미지를 자세히 분석하세요.');
    const image = String(payload?.image || '');
    if (!image.startsWith('data:image/')) throw new Error('분석할 이미지가 없습니다.');

    const data = await requestNvidiaJson(NVIDIA_CHAT_URL, {
      model,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: image } },
        ],
      }],
      max_tokens: 1024,
      temperature: 0.2,
      stream: false,
    });

    return { ok: true, text: data?.choices?.[0]?.message?.content || JSON.stringify(data) };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});

ipcMain.handle('nvidia-video-generate', async (_event, payload) => {
  try {
    const image = String(payload?.image || '');
    if (!image.startsWith('data:image/')) throw new Error('영상화할 이미지가 없습니다.');

    const data = await requestNvidiaJson(NVIDIA_VIDEO_URL, {
      image,
      seed: 0,
      cfg_scale: 1.8,
      motion_bucket_id: 127,
    }, 180000);

    return { ok: true, video: extractArtifactDataUrl(data, 'video/mp4') };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});

ipcMain.handle('browser-open', async () => {
  return sendBrowserCommand('open');
});

ipcMain.handle('browser-goto', async (_event, payload) => {
  return sendBrowserCommand('goto', payload);
});

ipcMain.handle('browser-click', async (_event, payload) => {
  return sendBrowserCommand('click', payload);
});

ipcMain.handle('browser-type', async (_event, payload) => {
  return sendBrowserCommand('type', payload);
});

ipcMain.handle('browser-scroll', async (_event, payload) => {
  return sendBrowserCommand('scroll', payload);
});

ipcMain.handle('browser-screenshot', async () => {
  return sendBrowserCommand('screenshot');
});

ipcMain.handle('browser-close', async () => {
  return sendBrowserCommand('close');
});

ipcMain.handle('diagnostics-app', async () => {
  return runAppDiagnostics();
});

ipcMain.handle('diagnostics-nvidia', async () => {
  return runNvidiaDiagnostics();
});

ipcMain.handle('diagnostics-browser', async () => {
  return runBrowserDiagnostics();
});

ipcMain.handle('diagnostics-upgrade-plan', async () => {
  return createUpgradePlan();
});

ipcMain.handle('triad-diagnostics', async (_event, payload = {}) => {
  try {
    return await runCliDiagnostics(payload.projectPath || process.cwd());
  } catch (error) {
    return { ok: false, error: error.message || String(error), providers: [] };
  }
});

ipcMain.handle('triad-preview', async (_event, payload = {}) => {
  try {
    return { ok: true, ...createWorkflowPreview(payload) };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  }
});

ipcMain.handle('triad-nvidia-models', async () => {
  try {
    return { ok: true, models: await listNvidiaModels() };
  } catch (error) {
    return { ok: false, models: [], error: error.message || String(error) };
  }
});

ipcMain.handle('triad-plan', async (_event, payload = {}) => {
  try {
    const task = String(payload.task || '').trim();
    const projectPath = String(payload.projectPath || process.cwd());
    if (!task) throw new Error('작업 내용을 입력하세요.');

    const runtime = normalizeTriadRuntime(payload.runtime);
    const preset = NVIDIA_PRESET_VALUES[runtime.nvidiaPreset];
    const model = runtime.nvidiaModel || process.env.NVIDIA_CHAT_MODEL;
    const nvidiaDraft = await requestNvidia({
      model,
      mode: 'triad-planning',
      maxTokens: preset.maxTokens,
      temperature: preset.temperature,
      topP: preset.topP,
      messages: [{ role: 'user', content: buildNvidiaTaskPrompt({ task, projectPath }) }],
    });

    const claude = await runClaudeReview({ task, projectPath, nvidiaDraft, runtime });
    if (!claude.ok) {
      return {
        ok: false,
        stage: 'claude',
        nvidiaDraft,
        error: claude.stderr || claude.error || 'Claude Code 검토에 실패했습니다.',
      };
    }

    return { ok: true, stage: 'planned', nvidiaDraft, claudePlan: claude.text };
  } catch (error) {
    return { ok: false, stage: 'nvidia', error: error.message || String(error) };
  }
});

ipcMain.handle('triad-implement', async (_event, payload = {}) => {
  try {
    const result = await runCodexImplementation(payload);
    return {
      ok: result.ok,
      stage: 'codex',
      output: result.stdout,
      error: result.stderr || result.error,
      code: result.code,
    };
  } catch (error) {
    return { ok: false, stage: 'codex', error: error.message || String(error) };
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  await shutdownBrowserWorker();

  if (process.platform !== 'darwin') {
    app.quit();
  }
});
