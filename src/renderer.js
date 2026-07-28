import './index.css';
import { MODEL_OPTIONS, DEFAULT_MODEL_SELECTION } from './modelOptions.js';
import { DEFAULT_TRIAD_RUNTIME, TRIAD_OPTIONS, normalizeTriadRuntime } from './orchestration/runtime-options.js';
import arionHeroUrl from '../assets/arion-hero-v2.png';
import arionTriadHeroUrl from '../assets/arion-triad-hero-v2.png';

const root = document.querySelector('#root');

const STORAGE_KEY_MODELS = 'arion_model_settings';
const STORAGE_KEY_TRIAD = 'arion_triad_runtime_settings';
const STORAGE_KEY_HISTORY = 'arion_work_history';
let triadSession = null;

const pageInfo = {
  chat: {
    title: 'AI 대화',
    desc: '질문, 기획, 아이디어 정리를 ARION에게 요청하세요.',
    modelType: 'chat'
  },
  coding: {
    title: '코딩 요청',
    desc: '오류 수정, 코드 작성, 앱 기능 구현을 요청하세요.',
    modelType: 'coding'
  },
  triad: {
    title: 'AI 개발 파이프라인',
    desc: 'NVIDIA 초안, Claude Code 설계 검토, Codex 구현과 검증을 순서대로 실행합니다.',
    modelType: 'coding'
  },
  image: {
    title: '이미지 생성',
    desc: '텍스트 프롬프트로 이미지를 생성하기 위한 화면입니다.',
    modelType: 'imageGeneration'
  },
  vision: {
    title: '이미지 인식',
    desc: '이미지를 업로드하고 장면, 캐릭터, 배경, 스타일을 분석합니다.',
    modelType: 'vision'
  },
  video: {
    title: '이미지 영상화',
    desc: '이미지를 기반으로 영상 움직임과 카메라 연출을 설계합니다.',
    modelType: 'video'
  },
  ocr: {
    title: 'OCR',
    desc: '이미지 속 글자, 문서, 표를 추출하고 정리합니다.',
    modelType: 'ocr'
  },
  browser: {
    title: '브라우저 작업',
    desc: '브라우저를 열고 URL 접속, 화면 캡처를 실행합니다.',
    modelType: 'chat'
  },
  diagnostics: {
    title: '자가진단',
    desc: 'ARION 앱 상태, NVIDIA 연결, 브라우저 모듈, 업그레이드 계획을 점검합니다.',
    modelType: 'chat'
  },
  history: {
    title: '내 작업물',
    desc: '생성한 대화, 코드, 프롬프트, 분석 결과를 확인합니다.',
    modelType: 'chat'
  },
  settings: {
    title: '설정',
    desc: 'NVIDIA 모델 기본값과 앱 설정을 관리합니다.',
    modelType: 'chat'
  }
};

let currentPage = 'chat';
let chatRequestRunning = false;

const loadModelSettings = () => {
  return {
    ...DEFAULT_MODEL_SELECTION,
    ...JSON.parse(localStorage.getItem(STORAGE_KEY_MODELS) || '{}')
  };
};

const saveModelSettings = (settings) => {
  localStorage.setItem(STORAGE_KEY_MODELS, JSON.stringify(settings));
};

const loadHistory = () => {
  return JSON.parse(localStorage.getItem(STORAGE_KEY_HISTORY) || '[]');
};

const saveHistory = (item) => {
  const history = loadHistory();

  history.unshift({
    id: Date.now(),
    createdAt: new Date().toLocaleString(),
    ...item
  });

  localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(history.slice(0, 50)));
};

const clearHistory = () => {
  localStorage.removeItem(STORAGE_KEY_HISTORY);
};

const exportHistory = () => {
  const history = loadHistory();
  const blob = new Blob([JSON.stringify(history, null, 2)], {
    type: 'application/json'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);

  link.href = url;
  link.download = `arion-history-${date}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

const getCurrentModel = () => {
  const settings = loadModelSettings();
  const modelType = pageInfo[currentPage].modelType;

  return settings[modelType];
};

const makeModelOptions = (type) => {
  const settings = loadModelSettings();

  return MODEL_OPTIONS[type]
    .map((model) => {
      const selected = settings[type] === model.value ? 'selected' : '';
      return `<option value="${model.value}" ${selected}>${model.label}</option>`;
    })
    .join('');
};

const modelSelect = (label, type, id) => {
  return `
    <label class="field">
      <span>${label}</span>
      <select id="${id}" data-model-type="${type}">
        ${makeModelOptions(type)}
      </select>
    </label>
  `;
};

const appShell = () => {
  root.innerHTML = `
    <div class="app">
      <aside class="sidebar">
        <div class="brand">
          <div class="logo">A</div>
          <div>
            <h1>ARION AI</h1>
            <p>NVIDIA Desktop Assistant</p>
          </div>
        </div>

        <nav class="menu">
          <button class="active" data-page="chat">AI 대화</button>
          <button data-page="coding">코딩 요청</button>
          <button data-page="triad">AI 개발 파이프라인</button>
          <button data-page="image">이미지 생성</button>
          <button data-page="vision">이미지 인식</button>
          <button data-page="video">이미지 영상화</button>
          <button data-page="ocr">OCR</button>
          <button data-page="browser">브라우저 작업</button>
          <button data-page="diagnostics">자가진단</button>
          <button data-page="history">내 작업물</button>
          <button data-page="settings">설정</button>
        </nav>

        <div class="sidebar-bottom">
          <p>NVIDIA × Claude Code × Codex</p>
          <span>Local subscription mode</span>
        </div>
      </aside>

      <main class="main">
        <section class="topbar">
          <div>
            <h2 id="page-title">AI 대화</h2>
            <p id="page-desc">질문, 기획, 아이디어 정리를 ARION에게 요청하세요.</p>
          </div>
          <button class="primary-btn" id="top-action-btn">새 작업</button>
        </section>

        <section id="page-content"></section>
      </main>
    </div>
  `;
};

const featureHeader = (badge, title, desc, model) => {
  return `
    <section class="feature-hero">
      <div>
        <span class="badge">${badge}</span>
        <h3>${title}</h3>
        <p>${desc}</p>
      </div>

      <div class="model-status-card">
        <span>현재 모델</span>
        <strong>${model}</strong>
      </div>
    </section>
  `;
};

const chatWorkspace = (type) => {
  return `
    <section class="workspace">
      <div class="workspace-header">
        <h3>${pageInfo[type].title}</h3>
        <p>${pageInfo[type].desc}</p>
      </div>

      <div class="current-model-box">
        <span>현재 선택 모델</span>
        <strong>${getCurrentModel()}</strong>
      </div>

      <div class="messages" id="messages">
        <div class="message ai">
          <div class="avatar">A</div>
          <div class="bubble">
            안녕하세요. 저는 ARION AI입니다. 요청을 입력하면 선택한 NVIDIA 모델로 답변을 생성합니다.
          </div>
        </div>
      </div>

      <div class="input-area">
        <textarea id="user-input" placeholder="요청 내용을 입력하세요"></textarea>
        <button id="send-btn">보내기</button>
        <button class="cancel-request-btn" id="cancel-request-btn" hidden>취소</button>
      </div>
    </section>
  `;
};

const chatPage = () => {
  const model = getCurrentModel();

  return `
    <section class="brand-visual" aria-label="ARION brand">
      <img src="${arionHeroUrl}" alt="ARION, 생각보다 먼저 달린다" />
    </section>

    ${featureHeader(
      'AI Chat',
      '무엇을 도와드릴까요?',
      '기획, 정리, 아이디어, 프롬프트 작성까지 ARION에게 요청할 수 있습니다.',
      model
    )}

    <section class="quick-grid">
      <button class="quick-card" data-prompt="ARION AI 데스크톱 앱의 다음 개발 순서를 정리해줘">
        <strong>앱 기획 정리</strong>
        <span>아이디어를 실행 가능한 구조로 정리</span>
      </button>
      <button class="quick-card" data-prompt="AI 콘텐츠 제작 앱의 메뉴 구조를 설계해줘">
        <strong>메뉴 설계</strong>
        <span>앱 메뉴와 기능 흐름 제안</span>
      </button>
      <button class="quick-card" data-prompt="오늘 작업 우선순위를 정리해줘">
        <strong>작업 우선순위</strong>
        <span>지금 해야 할 일 정리</span>
      </button>
    </section>

    ${chatWorkspace('chat')}
  `;
};

const codingPage = () => {
  const model = getCurrentModel();

  return `
    ${featureHeader(
      'Coding Assistant',
      '코딩 작업을 요청하세요',
      '오류 로그, 만들 기능, 수정 요청을 입력하면 NVIDIA 모델이 코드 수정 방향을 생성합니다.',
      model
    )}

    <section class="tool-card">
      <h3>코딩 요청 설정</h3>

      <div class="form-grid">
        ${modelSelect('코딩 모델', 'coding', 'coding-model-inline')}

        <label class="field">
          <span>작업 종류</span>
          <select id="coding-type">
            <option value="오류 수정">오류 수정</option>
            <option value="새 기능 만들기">새 기능 만들기</option>
            <option value="코드 정리 / 리팩토링">코드 정리 / 리팩토링</option>
            <option value="코드 설명">코드 설명</option>
            <option value="UI 개선">UI 개선</option>
          </select>
        </label>
      </div>

      <label class="field full">
        <span>요청 내용</span>
        <textarea id="coding-request" placeholder="예: Electron 앱에서 이미지 업로드 기능을 만들어줘"></textarea>
      </label>

      <div class="form-grid browser-command-grid">
        <label class="field">
          <span>CSS 선택자</span>
          <input id="browser-selector" placeholder="예: input[name=q] 또는 button.submit" />
        </label>
        <label class="field">
          <span>입력할 텍스트</span>
          <input id="browser-text" placeholder="선택한 요소에 입력할 내용" />
        </label>
        <label class="field">
          <span>스크롤 거리(px)</span>
          <input id="browser-scroll-amount" type="number" min="-10000" max="10000" value="600" />
        </label>
      </div>

      <label class="field full">
        <span>오류 로그 / 기존 코드</span>
        <textarea id="coding-context" placeholder="오류 메시지나 수정할 코드를 붙여넣으세요"></textarea>
      </label>

      <button class="action-btn" id="coding-generate-btn">NVIDIA로 코딩 답변 생성</button>
    </section>

    <section class="result-card">
      <h3>결과</h3>
      <pre id="coding-result">아직 생성된 결과가 없습니다.</pre>
    </section>
  `;
};

const imagePage = () => {
  const model = getCurrentModel();

  return `
    ${featureHeader(
      'Image Generation',
      '이미지 생성 프롬프트를 작성하세요',
      '스타일, 비율, 목적을 선택해 NVIDIA 이미지 생성 모델에 보낼 프롬프트를 준비합니다.',
      model
    )}

    <section class="tool-card">
      <h3>이미지 생성 설정</h3>

      <div class="form-grid">
        ${modelSelect('이미지 생성 모델', 'imageGeneration', 'image-model-inline')}

        <label class="field">
          <span>이미지 비율</span>
          <select id="image-ratio">
            <option value="1:1">1:1 정사각형</option>
            <option value="9:16">9:16 쇼츠/릴스</option>
            <option value="16:9">16:9 유튜브/썸네일</option>
            <option value="4:5">4:5 인스타 피드</option>
          </select>
        </label>

        <label class="field">
          <span>스타일</span>
          <select id="image-style">
            <option value="시네마틱">시네마틱</option>
            <option value="실사">실사</option>
            <option value="애니메이션">애니메이션</option>
            <option value="동화책">동화책</option>
            <option value="상품 상세페이지">상품 상세페이지</option>
            <option value="쇼츠 썸네일">쇼츠 썸네일</option>
          </select>
        </label>

        <label class="field">
          <span>목적</span>
          <select id="image-purpose">
            <option value="쇼츠 컷 이미지">쇼츠 컷 이미지</option>
            <option value="썸네일">썸네일</option>
            <option value="캐릭터 레퍼런스">캐릭터 레퍼런스</option>
            <option value="상품 이미지">상품 이미지</option>
            <option value="SNS 홍보 이미지">SNS 홍보 이미지</option>
          </select>
        </label>
      </div>

      <label class="field full">
        <span>이미지 설명</span>
        <textarea id="image-prompt" placeholder="예: 따뜻한 조명 아래 어머니와 아이가 서로를 바라보는 감동적인 장면"></textarea>
      </label>

      <button class="action-btn" id="image-generate-btn">NVIDIA로 이미지 생성</button>
    </section>

    <section class="result-card">
      <h3>생성 결과</h3>
      <pre id="image-result">아직 생성 요청이 없습니다.</pre>
    </section>
  `;
};

const visionPage = () => {
  const model = getCurrentModel();

  return `
    ${featureHeader(
      'Image Understanding',
      '이미지를 업로드해서 분석하세요',
      '이미지 속 캐릭터, 배경, 구도, 스타일, 프롬프트 추출을 준비합니다.',
      model
    )}

    <section class="tool-card">
      <h3>이미지 인식 설정</h3>

      <div class="form-grid">
        ${modelSelect('이미지 인식 모델', 'vision', 'vision-model-inline')}

        <label class="field">
          <span>분석 방식</span>
          <select id="vision-type">
            <option value="전체 분석">전체 분석</option>
            <option value="캐릭터 분석">캐릭터 분석</option>
            <option value="배경 분석">배경 분석</option>
            <option value="구도/카메라 분석">구도/카메라 분석</option>
            <option value="이미지 → 프롬프트 추출">이미지 → 프롬프트 추출</option>
          </select>
        </label>
      </div>

      <label class="upload-box">
        <input type="file" id="vision-file" accept="image/*" />
        <span>이미지를 선택하세요</span>
      </label>

      <div class="preview-box" id="vision-preview">이미지 미리보기가 여기에 표시됩니다.</div>

      <label class="field full">
        <span>추가 요청</span>
        <textarea id="vision-request" placeholder="예: 이 이미지를 쇼츠 영상 프롬프트로 바꿔줘"></textarea>
      </label>

      <button class="action-btn" id="vision-analyze-btn">NVIDIA로 이미지 분석</button>
    </section>

    <section class="result-card">
      <h3>분석 결과</h3>
      <pre id="vision-result">아직 분석 요청이 없습니다.</pre>
    </section>
  `;
};

const videoPage = () => {
  const model = getCurrentModel();

  return `
    ${featureHeader(
      'Image to Video',
      '이미지를 영상화할 움직임을 설계하세요',
      '이미지, 영상 길이, 카메라 움직임, 장면 동작을 설정합니다.',
      model
    )}

    <section class="tool-card">
      <h3>이미지 영상화 설정</h3>

      <div class="form-grid">
        ${modelSelect('이미지 영상화 모델', 'video', 'video-model-inline')}

        <label class="field">
          <span>영상 길이</span>
          <select id="video-length">
            <option value="5">5초</option>
            <option value="6">6초</option>
            <option value="8">8초</option>
            <option value="10">10초</option>
          </select>
        </label>

        <label class="field">
          <span>카메라 움직임</span>
          <select id="camera-motion">
            <option value="천천히 줌인">천천히 줌인</option>
            <option value="왼쪽으로 팬">왼쪽으로 팬</option>
            <option value="오른쪽으로 팬">오른쪽으로 팬</option>
            <option value="부드러운 회전">부드러운 회전</option>
            <option value="핸드헬드 느낌">핸드헬드 느낌</option>
            <option value="고정 카메라">고정 카메라</option>
          </select>
        </label>

        <label class="field">
          <span>영상 목적</span>
          <select id="video-purpose">
            <option value="쇼츠 컷">쇼츠 컷</option>
            <option value="상품 홍보">상품 홍보</option>
            <option value="캐릭터 소개">캐릭터 소개</option>
            <option value="시네마틱 장면">시네마틱 장면</option>
          </select>
        </label>
      </div>

      <label class="upload-box">
        <input type="file" id="video-file" accept="image/*" />
        <span>영상화할 이미지를 선택하세요</span>
      </label>

      <div class="preview-box" id="video-preview">이미지 미리보기가 여기에 표시됩니다.</div>

      <label class="field full">
        <span>움직임 설명</span>
        <textarea id="video-motion" placeholder="예: 인물이 천천히 고개를 돌리며 창밖을 바라본다"></textarea>
      </label>

      <button class="action-btn" id="video-generate-btn">NVIDIA로 영상 생성</button>
    </section>

    <section class="result-card">
      <h3>영상 요청 미리보기</h3>
      <pre id="video-result">아직 영상 요청이 없습니다.</pre>
    </section>
  `;
};

const ocrPage = () => {
  const model = getCurrentModel();

  return `
    ${featureHeader(
      'OCR',
      '이미지 속 글자를 추출하세요',
      '문서, 캡처, 표 이미지에서 텍스트를 추출하고 정리합니다.',
      model
    )}

    <section class="tool-card">
      <h3>OCR 설정</h3>

      <div class="form-grid">
        ${modelSelect('OCR 모델', 'ocr', 'ocr-model-inline')}

        <label class="field">
          <span>추출 방식</span>
          <select id="ocr-type">
            <option value="원문 그대로 추출">원문 그대로 추출</option>
            <option value="표로 정리">표로 정리</option>
            <option value="요약 정리">요약 정리</option>
            <option value="번역 포함">번역 포함</option>
          </select>
        </label>
      </div>

      <label class="upload-box">
        <input type="file" id="ocr-file" accept="image/*" />
        <span>OCR 이미지 선택</span>
      </label>

      <div class="preview-box" id="ocr-preview">이미지 미리보기가 여기에 표시됩니다.</div>

      <button class="action-btn" id="ocr-run-btn">OCR 요청 만들기</button>
    </section>

    <section class="result-card">
      <h3>OCR 요청 미리보기</h3>
      <pre id="ocr-result">아직 OCR 요청이 없습니다.</pre>
    </section>
  `;
};

const browserPage = () => {
  const model = getCurrentModel();

  return `
    ${featureHeader(
      'Browser Agent',
      '브라우저 작업',
      'ARION이 브라우저를 열고 URL 접속, 화면 캡처를 수행합니다. Playwright는 worker에서만 실행됩니다.',
      model
    )}

    <section class="tool-card">
      <h3>브라우저 제어</h3>

      <label class="field full">
        <span>접속할 URL</span>
        <input id="browser-url" placeholder="예: https://www.google.com 또는 naver.com" />
      </label>

      <div class="browser-actions">
        <button class="action-btn" id="browser-open-btn">브라우저 열기</button>
        <button class="action-btn" id="browser-goto-btn">URL 접속</button>
        <button class="action-btn" id="browser-shot-btn">화면 캡처</button>
        <button class="secondary-btn" id="browser-click-btn">요소 클릭</button>
        <button class="secondary-btn" id="browser-type-btn">텍스트 입력</button>
        <button class="secondary-btn" id="browser-scroll-btn">스크롤</button>
        <button class="danger-btn" id="browser-close-btn">브라우저 닫기</button>
      </div>
    </section>

    <section class="result-card">
      <h3>브라우저 상태</h3>
      <pre id="browser-result">아직 실행된 작업이 없습니다.</pre>
    </section>

    <section class="result-card">
      <h3>화면 캡처</h3>
      <div class="browser-preview" id="browser-preview">
        캡처 이미지가 여기에 표시됩니다.
      </div>
    </section>
  `;
};

const diagnosticsPage = () => {
  return `
    ${featureHeader(
      'Self Diagnosis',
      '자가진단 / 셀프 업그레이드 준비',
      '앱 상태, NVIDIA 연결, 브라우저 worker 구조, 업그레이드 계획을 점검합니다.',
      'Safe Diagnostic Mode'
    )}

    <section class="tool-card">
      <h3>자가진단 실행</h3>

      <div class="browser-actions">
        <button class="action-btn" id="diagnostics-app-btn">앱 상태 점검</button>
        <button class="action-btn" id="diagnostics-nvidia-btn">NVIDIA 연결 점검</button>
        <button class="action-btn" id="diagnostics-browser-btn">브라우저 모듈 점검</button>
        <button class="action-btn" id="diagnostics-upgrade-btn">업그레이드 계획 생성</button>
      </div>

      <p class="note">
        이 기능은 파일을 직접 수정하지 않습니다. 읽기/상태 확인만 수행하고, 수정 전에는 반드시 사용자 승인이 필요합니다.
      </p>
    </section>

    <section class="result-card">
      <h3>진단 결과</h3>
      <div id="diagnostics-result">아직 진단 결과가 없습니다.</div>
    </section>
  `;
};

const loadTriadRuntime = () => {
  try {
    return normalizeTriadRuntime(JSON.parse(localStorage.getItem(STORAGE_KEY_TRIAD) || '{}'));
  } catch {
    return { ...DEFAULT_TRIAD_RUNTIME };
  }
};

const saveTriadRuntime = (runtime) => {
  const normalized = normalizeTriadRuntime(runtime);
  localStorage.setItem(STORAGE_KEY_TRIAD, JSON.stringify(normalized));
  return normalized;
};

const escapeAttribute = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

const optionTags = (items, selected) => items.map((item) => {
  const option = typeof item === 'string' ? { value: item, label: item } : item;
  return `<option value="${escapeAttribute(option.value)}" ${option.value === selected ? 'selected' : ''}>${option.label}</option>`;
}).join('');

const readTriadRuntimeForm = () => saveTriadRuntime({
  nvidiaModel: document.querySelector('#triad-nvidia-model')?.value,
  nvidiaPreset: document.querySelector('#triad-nvidia-preset')?.value,
  claudeModel: document.querySelector('#triad-claude-model')?.value,
  claudeEffort: document.querySelector('#triad-claude-effort')?.value,
  codexModel: document.querySelector('#triad-codex-model')?.value,
  codexEffort: document.querySelector('#triad-codex-effort')?.value,
  codexSpeed: document.querySelector('#triad-codex-speed')?.value,
});

const triadPage = () => {
  const runtime = loadTriadRuntime();
  return `
    ${featureHeader(
      'Verified Build Pipeline',
      '세 AI가 역할을 나눠 만드는 개발 작업실',
      'NVIDIA는 빠르게 초안을 만들고, Claude Code는 저장소를 읽기 전용으로 검토하며, Codex가 승인된 계획을 구현하고 테스트합니다.',
      'Local CLI + NVIDIA API'
    )}

    <section class="brand-visual" aria-label="ARION three-agent pipeline">
      <img src="${arionTriadHeroUrl}" alt="세 개의 AI 흐름이 하나의 아리온 질주로 합쳐지는 모습" />
    </section>

    <section class="tool-card">
      <h3>1. 연결 상태 확인</h3>
      <div class="inline-actions">
        <button class="secondary-btn" id="triad-diagnostics-btn">세 도구 연결 점검</button>
      </div>
      <div class="provider-grid" id="triad-provider-status">
        <article class="provider-card"><strong>NVIDIA</strong><span>점검 전</span></article>
        <article class="provider-card"><strong>Claude Code</strong><span>점검 전</span></article>
        <article class="provider-card"><strong>Codex</strong><span>점검 전</span></article>
      </div>
    </section>

    <section class="tool-card">
      <div class="section-row">
        <div>
          <h3>2. 모델·속도·추론 설정</h3>
          <p class="note">각 단계가 맡은 역할에 맞춰 실행할 모델과 사고 깊이를 선택합니다.</p>
        </div>
        <button class="secondary-btn" id="triad-models-refresh-btn">NVIDIA 모델 불러오기</button>
      </div>

      <div class="agent-setting-grid">
        <article class="agent-setting-card nvidia-setting">
          <div class="agent-setting-title"><span>N</span><strong>NVIDIA 초안</strong></div>
          <label class="field">
            <span>모델</span>
            <input id="triad-nvidia-model" list="triad-nvidia-model-list" value="${escapeAttribute(runtime.nvidiaModel)}" spellcheck="false" />
            <datalist id="triad-nvidia-model-list"></datalist>
          </label>
          <label class="field">
            <span>생성 속도·깊이</span>
            <select id="triad-nvidia-preset">${optionTags(TRIAD_OPTIONS.nvidiaPresets, runtime.nvidiaPreset)}</select>
          </label>
        </article>

        <article class="agent-setting-card claude-setting">
          <div class="agent-setting-title"><span>C</span><strong>Claude Code 설계</strong></div>
          <label class="field">
            <span>모델</span>
            <select id="triad-claude-model">${optionTags(TRIAD_OPTIONS.claudeModels, runtime.claudeModel)}</select>
          </label>
          <label class="field">
            <span>추론 강도</span>
            <select id="triad-claude-effort">${optionTags(TRIAD_OPTIONS.claudeEfforts, runtime.claudeEffort)}</select>
          </label>
        </article>

        <article class="agent-setting-card codex-setting">
          <div class="agent-setting-title"><span>X</span><strong>Codex 구현</strong></div>
          <label class="field">
            <span>모델</span>
            <select id="triad-codex-model">${optionTags(TRIAD_OPTIONS.codexModels, runtime.codexModel)}</select>
          </label>
          <label class="field">
            <span>추론 강도</span>
            <select id="triad-codex-effort">${optionTags(TRIAD_OPTIONS.codexEfforts, runtime.codexEffort)}</select>
          </label>
          <label class="field">
            <span>응답 속도</span>
            <select id="triad-codex-speed">${optionTags(TRIAD_OPTIONS.codexSpeeds, runtime.codexSpeed)}</select>
          </label>
          <p class="credit-warning">빠른 모드는 지원 모델에서 더 많은 ChatGPT 크레딧을 사용할 수 있습니다.</p>
        </article>
      </div>
      <p class="status-line" id="triad-model-status" aria-live="polite">설정은 이 PC에 자동 저장됩니다.</p>
    </section>

    <section class="tool-card">
      <h3>3. 만들 작업 입력</h3>
      <label class="field full">
        <span>프로젝트 폴더</span>
        <input id="triad-project-path" value="D:\\GitHub\\nvidea" spellcheck="false" />
      </label>
      <label class="field full">
        <span>작업 요청</span>
        <textarea id="triad-task" placeholder="예: 로그인 오류를 재현하고 원인을 찾은 뒤 수정, 테스트, 패키징까지 진행해줘."></textarea>
      </label>
      <div class="approval-note">
        <strong>승인 경계</strong>
        <span>계획 생성은 읽기 전용입니다. Codex 구현 버튼을 누를 때만 프로젝트 파일 수정이 허용됩니다. 배포·게시·삭제는 자동 실행하지 않습니다.</span>
      </div>
      <div class="inline-actions settings-actions">
        <button class="secondary-btn" id="triad-preview-btn">프롬프트 미리보기</button>
        <button class="action-btn" id="triad-plan-btn">NVIDIA + Claude 계획 생성</button>
        <button class="danger-btn" id="triad-implement-btn" disabled>승인하고 Codex 구현</button>
      </div>
      <p class="status-line" id="triad-run-status" aria-live="polite"></p>
    </section>

    <section class="result-card">
      <h3>단계별 결과</h3>
      <div class="triad-results">
        <article><strong>NVIDIA 초안</strong><pre id="triad-nvidia-result">아직 실행되지 않았습니다.</pre></article>
        <article><strong>Claude Code 검토</strong><pre id="triad-claude-result">아직 실행되지 않았습니다.</pre></article>
        <article><strong>Codex 구현·테스트</strong><pre id="triad-codex-result">아직 실행되지 않았습니다.</pre></article>
      </div>
    </section>
  `;
};

const historyPage = () => {
  const history = loadHistory();

  const cards = history.length
    ? history
        .map(
          (item) => `
            <article class="history-card">
              <div>
                <span>${item.type}</span>
                <h4>${item.title}</h4>
                <p>${item.createdAt}</p>
              </div>
              <pre>${item.content}</pre>
            </article>
          `
        )
        .join('')
    : `<div class="empty-card">아직 저장된 작업물이 없습니다.</div>`;

  return `
    ${featureHeader(
      'History',
      '내 작업물',
      '생성한 요청과 결과를 이 PC에 임시 저장합니다.',
      'localStorage'
    )}

    <section class="tool-card">
      <div class="section-row">
        <h3>작업 기록</h3>
        <div class="inline-actions">
          <button class="secondary-btn" id="export-history-btn">기록 내보내기</button>
          <button class="danger-btn" id="clear-history-btn">기록 삭제</button>
        </div>
      </div>

      <div class="history-list">
        ${cards}
      </div>
    </section>
  `;
};

const settingsPage = () => {
  return `
    ${featureHeader(
      'Settings',
      '모델 설정',
      '기능별 기본 NVIDIA 모델을 선택하세요.',
      'NVIDIA API Key는 .env 파일에서 관리'
    )}

    <section class="tool-card">
      <h3>NVIDIA 모델 기본값</h3>

      <div class="form-grid">
        ${modelSelect('AI 대화 모델', 'chat', 'setting-chat-model')}
        ${modelSelect('코딩 모델', 'coding', 'setting-coding-model')}
        ${modelSelect('이미지 생성 모델', 'imageGeneration', 'setting-image-model')}
        ${modelSelect('이미지 인식 모델', 'vision', 'setting-vision-model')}
        ${modelSelect('이미지 영상화 모델', 'video', 'setting-video-model')}
        ${modelSelect('OCR 모델', 'ocr', 'setting-ocr-model')}
      </div>

      <div class="inline-actions settings-actions">
        <button class="action-btn" id="save-settings-btn">설정 저장</button>
        <button class="secondary-btn" id="reset-settings-btn">기본값 복원</button>
        <button class="secondary-btn" id="test-nvidia-btn">NVIDIA 실제 연결 테스트</button>
      </div>
      <p class="status-line" id="nvidia-test-result" aria-live="polite"></p>
    </section>

    <section class="result-card">
      <h3>API 연결 상태</h3>
      <p class="note">
        AI 대화와 코딩 요청은 NVIDIA API를 사용합니다.
        브라우저 작업은 Playwright worker 기반으로 실행됩니다.
      </p>
    </section>
  `;
};

const renderPage = (page) => {
  currentPage = page;

  document.querySelector('#page-title').textContent = pageInfo[page].title;
  document.querySelector('#page-desc').textContent = pageInfo[page].desc;

  document.querySelectorAll('.menu button').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === page);
  });

  const content = document.querySelector('#page-content');

  const pages = {
    chat: chatPage,
    coding: codingPage,
    triad: triadPage,
    image: imagePage,
    vision: visionPage,
    video: videoPage,
    ocr: ocrPage,
    browser: browserPage,
    diagnostics: diagnosticsPage,
    history: historyPage,
    settings: settingsPage
  };

  content.innerHTML = pages[page]();

  bindPageEvents(page);
};

const addMessage = (role, text) => {
  const messages = document.querySelector('#messages');
  if (!messages) return null;

  const message = document.createElement('div');
  message.className = `message ${role}`;

  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.textContent = role === 'user' ? 'U' : 'A';

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;

  message.appendChild(avatar);
  message.appendChild(bubble);
  messages.appendChild(message);

  messages.scrollTop = messages.scrollHeight;

  return bubble;
};

const callNvidiaText = async ({ model, mode, text }) => {
  if (!window.arionAI) {
    throw new Error('preload 연결 실패: window.arionAI를 찾을 수 없습니다.');
  }

  const response = await window.arionAI.chat({
    model,
    mode,
    messages: [
      {
        role: 'user',
        content: text
      }
    ]
  });

  if (!response.ok) {
    throw new Error(response.error);
  }

  return response.text;
};

const sendChatMessage = async () => {
  if (chatRequestRunning) return;

  const input = document.querySelector('#user-input');
  const text = input.value.trim();

  if (!text) {
    alert('요청 내용을 입력하세요.');
    return;
  }

  const model = getCurrentModel();

  addMessage('user', text);
  input.value = '';

  const loadingBubble = addMessage('ai', 'NVIDIA AI가 답변을 생성하는 중입니다...');
  const sendButton = document.querySelector('#send-btn');
  const cancelButton = document.querySelector('#cancel-request-btn');

  chatRequestRunning = true;
  sendButton.disabled = true;
  cancelButton.hidden = false;

  try {
    const result = await callNvidiaText({
      model,
      mode: currentPage,
      text
    });

    loadingBubble.textContent = result;

    saveHistory({
      type: pageInfo[currentPage].title,
      title: text.slice(0, 40),
      content: result
    });
  } catch (error) {
    loadingBubble.textContent = error.message.includes('중단')
      ? '요청이 취소되었습니다.'
      : `오류가 발생했습니다.\n\n${error.message}`;
  } finally {
    chatRequestRunning = false;
    if (sendButton) sendButton.disabled = false;
    if (cancelButton) cancelButton.hidden = true;
  }
};

const previewImage = (inputId, previewId) => {
  const input = document.querySelector(inputId);
  const preview = document.querySelector(previewId);

  if (!input || !preview) return;

  input.addEventListener('change', () => {
    const file = input.files?.[0];

    if (!file) return;

    const reader = new FileReader();

    reader.onload = () => {
      preview.innerHTML = `<img src="${reader.result}" alt="preview" />`;
    };

    reader.readAsDataURL(file);
  });
};

const fileToDataUrl = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
};

const setBrowserResult = (text) => {
  const resultBox = document.querySelector('#browser-result');
  if (resultBox) resultBox.textContent = text;
};

const setDiagnosticsResult = (data) => {
  const resultBox = document.querySelector('#diagnostics-result');
  if (!resultBox) return;

  if (!data || data.status === 'running') {
    resultBox.innerHTML = `<p class="diagnostic-loading">${data?.message || '진단 중입니다...'}</p>`;
    return;
  }

  const checks = (data.checks || [])
    .map((check) => `
      <article class="diagnostic-item ${check.status === 'pass' ? 'pass' : 'fail'}">
        <span class="diagnostic-state">${check.status === 'pass' ? '정상' : '확인 필요'}</span>
        <div>
          <strong>${check.label}</strong>
          <p>${check.message}</p>
        </div>
      </article>
    `)
    .join('');

  const plan = (data.plan || [])
    .map((item) => `
      <article class="diagnostic-item plan">
        <span class="diagnostic-state">${item.step}</span>
        <div><strong>${item.title}</strong><p>${item.reason}</p></div>
      </article>
    `)
    .join('');

  resultBox.innerHTML = `
    <div class="diagnostic-summary ${data.ok ? 'pass' : 'fail'}">
      <strong>${data.title || '진단 결과'}</strong>
      <p>${data.summary || data.error || ''}</p>
    </div>
    <div class="diagnostic-list">${checks || plan}</div>
  `;
};

const bindPageEvents = () => {
  document.querySelectorAll('.quick-card').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.querySelector('#user-input');
      if (input) input.value = button.dataset.prompt;
    });
  });

  const sendBtn = document.querySelector('#send-btn');
  if (sendBtn) sendBtn.addEventListener('click', sendChatMessage);

  const cancelRequestBtn = document.querySelector('#cancel-request-btn');
  if (cancelRequestBtn) {
    cancelRequestBtn.addEventListener('click', async () => {
      cancelRequestBtn.disabled = true;
      await window.arionAI.cancel();
    });
  }

  const userInput = document.querySelector('#user-input');
  if (userInput) {
    userInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendChatMessage();
      }
    });
  }

  const triadDiagnosticsBtn = document.querySelector('#triad-diagnostics-btn');
  if (triadDiagnosticsBtn) {
    triadDiagnosticsBtn.addEventListener('click', async () => {
      const projectPath = document.querySelector('#triad-project-path').value.trim();
      const box = document.querySelector('#triad-provider-status');
      box.textContent = '연결 상태를 확인하는 중입니다...';
      const result = await window.arionTriad.diagnostics({ projectPath });
      box.innerHTML = '';
      (result.providers || []).forEach((provider) => {
        const card = document.createElement('article');
        card.className = `provider-card ${provider.ok ? 'pass' : 'fail'}`;
        const name = document.createElement('strong');
        const message = document.createElement('span');
        name.textContent = provider.name;
        message.textContent = provider.message;
        card.append(name, message);
        box.appendChild(card);
      });
      if (!result.providers?.length) box.textContent = result.error || '진단 결과가 없습니다.';
    });
  }

  const triadPreviewBtn = document.querySelector('#triad-preview-btn');
  if (triadPreviewBtn) {
    triadPreviewBtn.addEventListener('click', async () => {
      const task = document.querySelector('#triad-task').value.trim();
      const projectPath = document.querySelector('#triad-project-path').value.trim();
      const status = document.querySelector('#triad-run-status');
      const runtime = readTriadRuntimeForm();
      const result = await window.arionTriad.preview({ task, projectPath, runtime });
      status.className = `status-line ${result.ok ? 'pass' : 'fail'}`;
      status.textContent = result.ok
        ? result.stages.map((stage) => `${stage.title} · ${stage.mode}`).join(' → ')
        : result.error;
    });
  }

  const triadPlanBtn = document.querySelector('#triad-plan-btn');
  if (triadPlanBtn) {
    triadPlanBtn.addEventListener('click', async () => {
      const task = document.querySelector('#triad-task').value.trim();
      const projectPath = document.querySelector('#triad-project-path').value.trim();
      const status = document.querySelector('#triad-run-status');
      const implementBtn = document.querySelector('#triad-implement-btn');
      if (!task) return alert('만들 작업을 입력하세요.');
      status.className = 'status-line running';
      status.textContent = 'NVIDIA 초안 작성 후 Claude Code가 저장소를 검토하는 중입니다...';
      implementBtn.disabled = true;
      const runtime = readTriadRuntimeForm();
      const result = await window.arionTriad.plan({ task, projectPath, runtime });
      document.querySelector('#triad-nvidia-result').textContent = result.nvidiaDraft || '결과 없음';
      document.querySelector('#triad-claude-result').textContent = result.claudePlan || result.error || '결과 없음';
      status.className = `status-line ${result.ok ? 'pass' : 'fail'}`;
      status.textContent = result.ok ? '계획 생성 완료. 내용을 확인한 뒤 구현을 승인하세요.' : `계획 생성 실패: ${result.error}`;
      if (result.ok) {
        triadSession = { task, projectPath, claudePlan: result.claudePlan, runtime };
        implementBtn.disabled = false;
      }
    });
  }

  const triadModelsRefreshBtn = document.querySelector('#triad-models-refresh-btn');
  if (triadModelsRefreshBtn) {
    triadModelsRefreshBtn.addEventListener('click', async () => {
      const status = document.querySelector('#triad-model-status');
      const list = document.querySelector('#triad-nvidia-model-list');
      status.className = 'status-line running';
      status.textContent = 'NVIDIA에서 사용 가능한 모델을 조회하는 중입니다...';
      const result = await window.arionTriad.nvidiaModels();
      list.replaceChildren();
      (result.models || []).forEach((model) => {
        const option = document.createElement('option');
        option.value = model;
        list.appendChild(option);
      });
      status.className = `status-line ${result.ok ? 'pass' : 'fail'}`;
      status.textContent = result.ok
        ? `${result.models.length}개 모델을 불러왔습니다. 모델 입력칸에서 검색하세요.`
        : `모델 조회 실패: ${result.error}`;
    });
  }

  document.querySelectorAll('#triad-nvidia-model, #triad-nvidia-preset, #triad-claude-model, #triad-claude-effort, #triad-codex-model, #triad-codex-effort, #triad-codex-speed')
    .forEach((control) => control.addEventListener('change', () => {
      readTriadRuntimeForm();
      const status = document.querySelector('#triad-model-status');
      if (status) {
        status.className = 'status-line pass';
        status.textContent = '모델 실행 설정을 저장했습니다.';
      }
    }));

  const triadImplementBtn = document.querySelector('#triad-implement-btn');
  if (triadImplementBtn) {
    triadImplementBtn.addEventListener('click', async () => {
      if (!triadSession) return alert('먼저 계획을 생성하세요.');
      if (!confirm('Codex가 선택한 프로젝트의 파일을 수정하고 테스트하도록 승인할까요?\n배포·게시·삭제는 실행하지 않습니다.')) return;
      const status = document.querySelector('#triad-run-status');
      status.className = 'status-line running';
      status.textContent = 'Codex가 구현과 테스트를 수행하는 중입니다...';
      triadImplementBtn.disabled = true;
      const result = await window.arionTriad.implement(triadSession);
      document.querySelector('#triad-codex-result').textContent = result.output || result.error || '결과 없음';
      status.className = `status-line ${result.ok ? 'pass' : 'fail'}`;
      status.textContent = result.ok ? 'Codex 작업 완료. 출력에 기록된 테스트와 남은 인증을 확인하세요.' : `Codex 작업 실패: ${result.error}`;
      triadImplementBtn.disabled = false;
    });
  }

  const codingBtn = document.querySelector('#coding-generate-btn');
  if (codingBtn) {
    codingBtn.addEventListener('click', async () => {
      const model = document.querySelector('#coding-model-inline').value;
      const type = document.querySelector('#coding-type').value;
      const request = document.querySelector('#coding-request').value.trim();
      const context = document.querySelector('#coding-context').value.trim();
      const resultBox = document.querySelector('#coding-result');

      if (!request && !context) {
        alert('코딩 요청 내용이나 오류 로그를 입력하세요.');
        return;
      }

      resultBox.textContent = 'NVIDIA AI가 코딩 답변을 생성하는 중입니다...';

      const prompt = `
작업 종류: ${type}

요청 내용:
${request}

오류 로그 / 기존 코드:
${context}

위 내용을 기준으로 바로 적용 가능한 해결 방법과 필요한 코드를 작성해줘.
답변은 한국어로 작성하고, 코드가 필요한 경우 파일명과 교체 위치를 명확히 알려줘.
`;

      try {
        const result = await callNvidiaText({
          model,
          mode: 'coding',
          text: prompt
        });

        resultBox.textContent = result;

        saveHistory({
          type: '코딩 요청',
          title: request || '코딩 요청',
          content: result
        });
      } catch (error) {
        resultBox.textContent = `오류가 발생했습니다.\n\n${error.message}`;
      }
    });
  }

  const imageBtn = document.querySelector('#image-generate-btn');
  if (imageBtn) {
    imageBtn.addEventListener('click', async () => {
      const model = document.querySelector('#image-model-inline').value;
      const ratio = document.querySelector('#image-ratio').value;
      const style = document.querySelector('#image-style').value;
      const purpose = document.querySelector('#image-purpose').value;
      const prompt = document.querySelector('#image-prompt').value;

      const resultBox = document.querySelector('#image-result');
      if (!prompt.trim()) return alert('이미지 설명을 입력하세요.');

      resultBox.textContent = 'NVIDIA가 이미지를 생성하는 중입니다...';
      const response = await window.arionAI.generateImage({
        model,
        prompt: `${prompt}\nStyle: ${style}. Purpose: ${purpose}. Composition ratio: ${ratio}.`
      });

      if (!response.ok) {
        resultBox.textContent = `생성 실패\n\n${response.error}`;
        return;
      }

      resultBox.innerHTML = `<img src="${response.image}" alt="NVIDIA 생성 이미지" />`;
      saveHistory({ type: '이미지 생성', title: prompt, content: `${model}로 이미지 생성 완료` });
    });
  }

  previewImage('#vision-file', '#vision-preview');
  previewImage('#video-file', '#video-preview');
  previewImage('#ocr-file', '#ocr-preview');

  const visionBtn = document.querySelector('#vision-analyze-btn');
  if (visionBtn) {
    visionBtn.addEventListener('click', async () => {
      const model = document.querySelector('#vision-model-inline').value;
      const type = document.querySelector('#vision-type').value;
      const request = document.querySelector('#vision-request').value;

      const file = document.querySelector('#vision-file').files?.[0];
      const resultBox = document.querySelector('#vision-result');
      if (!file) return alert('분석할 이미지를 선택하세요.');

      resultBox.textContent = 'NVIDIA Vision이 이미지를 분석하는 중입니다...';
      const image = await fileToDataUrl(file);
      const response = await window.arionAI.analyzeImage({
        model,
        image,
        prompt: `분석 방식: ${type}. ${request || '이미지를 한국어로 자세히 분석하세요.'}`
      });

      resultBox.textContent = response.ok ? response.text : `분석 실패\n\n${response.error}`;
      if (response.ok) saveHistory({ type: '이미지 인식', title: request || type, content: response.text });
    });
  }

  const videoBtn = document.querySelector('#video-generate-btn');
  if (videoBtn) {
    videoBtn.addEventListener('click', async () => {
      const model = document.querySelector('#video-model-inline').value;
      const length = document.querySelector('#video-length').value;
      const camera = document.querySelector('#camera-motion').value;
      const purpose = document.querySelector('#video-purpose').value;
      const motion = document.querySelector('#video-motion').value;

      const file = document.querySelector('#video-file').files?.[0];
      const resultBox = document.querySelector('#video-result');
      if (!file) return alert('영상화할 이미지를 선택하세요.');
      if (file.size > 180000) return alert('NVIDIA 영상 API 직접 전송은 180KB 이하 이미지를 사용하세요.');

      resultBox.textContent = 'NVIDIA가 영상을 생성하는 중입니다...';
      const image = await fileToDataUrl(file);
      const response = await window.arionAI.generateVideo({ model, image, length, camera, purpose, motion });

      if (!response.ok) {
        resultBox.textContent = `영상 생성 실패\n\n${response.error}`;
        return;
      }

      resultBox.innerHTML = `<video src="${response.video}" controls autoplay loop></video>`;
      saveHistory({ type: '이미지 영상화', title: motion || '영상 생성', content: `${model}로 영상 생성 완료` });
    });
  }

  const ocrBtn = document.querySelector('#ocr-run-btn');
  if (ocrBtn) {
    ocrBtn.addEventListener('click', async () => {
      const model = document.querySelector('#ocr-model-inline').value;
      const type = document.querySelector('#ocr-type').value;

      const file = document.querySelector('#ocr-file').files?.[0];
      const resultBox = document.querySelector('#ocr-result');
      if (!file) return alert('글자를 추출할 이미지를 선택하세요.');

      resultBox.textContent = 'NVIDIA Vision OCR이 글자를 추출하는 중입니다...';
      const image = await fileToDataUrl(file);
      const response = await window.arionAI.analyzeImage({
        model,
        image,
        prompt: `OCR 추출 방식: ${type}. 이미지의 모든 글자를 원문 순서와 줄바꿈을 최대한 유지해 추출하세요. 설명 없이 추출 결과만 반환하세요.`
      });

      resultBox.textContent = response.ok ? response.text : `OCR 실패\n\n${response.error}`;
      if (response.ok) saveHistory({ type: 'OCR', title: 'OCR 추출', content: response.text });
    });
  }

  const browserOpenBtn = document.querySelector('#browser-open-btn');
  if (browserOpenBtn) {
    browserOpenBtn.addEventListener('click', async () => {
      setBrowserResult('브라우저를 여는 중입니다...');

      try {
        const result = await window.arionBrowser.open();

        if (!result.ok) {
          throw new Error(result.error);
        }

        setBrowserResult(result.message);
      } catch (error) {
        setBrowserResult(`오류가 발생했습니다.\n\n${error.message}`);
      }
    });
  }

  const browserGotoBtn = document.querySelector('#browser-goto-btn');
  if (browserGotoBtn) {
    browserGotoBtn.addEventListener('click', async () => {
      const url = document.querySelector('#browser-url').value.trim();

      if (!url) {
        alert('URL을 입력하세요.');
        return;
      }

      setBrowserResult('URL에 접속하는 중입니다...');

      try {
        const result = await window.arionBrowser.goto(url);

        if (!result.ok) {
          throw new Error(result.error);
        }

        setBrowserResult(
          `접속 완료\n\n제목: ${result.title}\nURL: ${result.url}`
        );

        saveHistory({
          type: '브라우저 작업',
          title: result.title || url,
          content: `URL 접속: ${result.url}`
        });
      } catch (error) {
        setBrowserResult(`오류가 발생했습니다.\n\n${error.message}`);
      }
    });
  }

  const browserShotBtn = document.querySelector('#browser-shot-btn');

  const runApprovedBrowserAction = async ({ action, summary, runningMessage }) => {
    if (!confirm(`${summary}\n\n이 작업을 실행할까요?`)) return;

    setBrowserResult(runningMessage);

    try {
      const result = await action();
      if (!result.ok) throw new Error(result.error);
      setBrowserResult(`${result.message}\n\n제목: ${result.title}\nURL: ${result.url}`);
    } catch (error) {
      setBrowserResult(`오류가 발생했습니다.\n\n${error.message}`);
    }
  };

  const browserClickBtn = document.querySelector('#browser-click-btn');
  if (browserClickBtn) {
    browserClickBtn.addEventListener('click', async () => {
      const selector = document.querySelector('#browser-selector').value.trim();
      if (!selector) return alert('클릭할 CSS 선택자를 입력하세요.');

      await runApprovedBrowserAction({
        summary: `클릭 대상: ${selector}`,
        runningMessage: '승인된 클릭을 실행하는 중입니다...',
        action: () => window.arionBrowser.click(selector)
      });
    });
  }

  const browserTypeBtn = document.querySelector('#browser-type-btn');
  if (browserTypeBtn) {
    browserTypeBtn.addEventListener('click', async () => {
      const selector = document.querySelector('#browser-selector').value.trim();
      const text = document.querySelector('#browser-text').value;
      if (!selector || !text) return alert('CSS 선택자와 입력 내용을 작성하세요.');

      await runApprovedBrowserAction({
        summary: `입력 대상: ${selector}\n입력 내용: ${text}`,
        runningMessage: '승인된 텍스트 입력을 실행하는 중입니다...',
        action: () => window.arionBrowser.type(selector, text)
      });
    });
  }

  const browserScrollBtn = document.querySelector('#browser-scroll-btn');
  if (browserScrollBtn) {
    browserScrollBtn.addEventListener('click', async () => {
      const amount = Number(document.querySelector('#browser-scroll-amount').value);

      await runApprovedBrowserAction({
        summary: `스크롤 거리: ${amount}px`,
        runningMessage: '스크롤하는 중입니다...',
        action: () => window.arionBrowser.scroll(amount)
      });
    });
  }

  if (browserShotBtn) {
    browserShotBtn.addEventListener('click', async () => {
      setBrowserResult('화면을 캡처하는 중입니다...');

      try {
        const result = await window.arionBrowser.screenshot();

        if (!result.ok) {
          throw new Error(result.error);
        }

        document.querySelector('#browser-preview').innerHTML = `
          <img src="${result.image}" alt="browser screenshot" />
        `;

        setBrowserResult(
          `캡처 완료\n\n제목: ${result.title}\nURL: ${result.url}`
        );

        saveHistory({
          type: '브라우저 캡처',
          title: result.title || '브라우저 캡처',
          content: `캡처 URL: ${result.url}`
        });
      } catch (error) {
        setBrowserResult(`오류가 발생했습니다.\n\n${error.message}`);
      }
    });
  }

  const browserCloseBtn = document.querySelector('#browser-close-btn');
  if (browserCloseBtn) {
    browserCloseBtn.addEventListener('click', async () => {
      setBrowserResult('브라우저를 닫는 중입니다...');

      try {
        const result = await window.arionBrowser.close();

        if (!result.ok) {
          throw new Error(result.error);
        }

        document.querySelector('#browser-preview').textContent =
          '캡처 이미지가 여기에 표시됩니다.';

        setBrowserResult(result.message);
      } catch (error) {
        setBrowserResult(`오류가 발생했습니다.\n\n${error.message}`);
      }
    });
  }

  const diagnosticsAppBtn = document.querySelector('#diagnostics-app-btn');
  if (diagnosticsAppBtn) {
    diagnosticsAppBtn.addEventListener('click', async () => {
      setDiagnosticsResult({ status: 'running', message: '앱 상태 점검 중입니다...' });

      const result = await window.arionDiagnostics.appStatus();
      setDiagnosticsResult(result);
    });
  }

  const diagnosticsNvidiaBtn = document.querySelector('#diagnostics-nvidia-btn');
  if (diagnosticsNvidiaBtn) {
    diagnosticsNvidiaBtn.addEventListener('click', async () => {
      setDiagnosticsResult({ status: 'running', message: 'NVIDIA 연결 점검 중입니다...' });

      const result = await window.arionDiagnostics.nvidiaStatus();
      setDiagnosticsResult(result);
    });
  }

  const diagnosticsBrowserBtn = document.querySelector('#diagnostics-browser-btn');
  if (diagnosticsBrowserBtn) {
    diagnosticsBrowserBtn.addEventListener('click', async () => {
      setDiagnosticsResult({ status: 'running', message: '브라우저 모듈 점검 중입니다...' });

      const result = await window.arionDiagnostics.browserStatus();
      setDiagnosticsResult(result);
    });
  }

  const diagnosticsUpgradeBtn = document.querySelector('#diagnostics-upgrade-btn');
  if (diagnosticsUpgradeBtn) {
    diagnosticsUpgradeBtn.addEventListener('click', async () => {
      setDiagnosticsResult({ status: 'running', message: '업그레이드 계획 생성 중입니다...' });

      const result = await window.arionDiagnostics.upgradePlan();
      setDiagnosticsResult(result);

      saveHistory({
        type: '자가진단',
        title: '업그레이드 계획',
        content: JSON.stringify(result, null, 2)
      });
    });
  }

  const saveSettingsBtn = document.querySelector('#save-settings-btn');
  if (saveSettingsBtn) {
    saveSettingsBtn.addEventListener('click', () => {
      const settings = {
        chat: document.querySelector('#setting-chat-model').value,
        coding: document.querySelector('#setting-coding-model').value,
        imageGeneration: document.querySelector('#setting-image-model').value,
        vision: document.querySelector('#setting-vision-model').value,
        video: document.querySelector('#setting-video-model').value,
        ocr: document.querySelector('#setting-ocr-model').value
      };

      saveModelSettings(settings);

      alert('모델 설정이 저장되었습니다.');
      renderPage('settings');
    });
  }

  const resetSettingsBtn = document.querySelector('#reset-settings-btn');
  if (resetSettingsBtn) {
    resetSettingsBtn.addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY_MODELS);
      renderPage('settings');
    });
  }

  const testNvidiaBtn = document.querySelector('#test-nvidia-btn');
  if (testNvidiaBtn) {
    testNvidiaBtn.addEventListener('click', async () => {
      const resultBox = document.querySelector('#nvidia-test-result');
      const model = document.querySelector('#setting-chat-model').value;
      resultBox.className = 'status-line running';
      resultBox.textContent = 'NVIDIA API에 실제 요청을 보내는 중입니다...';

      const result = await window.arionAI.testConnection(model);
      resultBox.className = `status-line ${result.ok ? 'pass' : 'fail'}`;
      resultBox.textContent = result.ok
        ? `${result.message} (${result.latencyMs}ms)`
        : `연결 실패: ${result.error}`;
    });
  }

  const exportHistoryBtn = document.querySelector('#export-history-btn');
  if (exportHistoryBtn) {
    exportHistoryBtn.addEventListener('click', exportHistory);
  }

  const clearHistoryBtn = document.querySelector('#clear-history-btn');
  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener('click', () => {
      if (confirm('작업 기록을 모두 삭제할까요?')) {
        clearHistory();
        renderPage('history');
      }
    });
  }
};

appShell();

document.querySelectorAll('.menu button').forEach((button) => {
  button.addEventListener('click', () => {
    renderPage(button.dataset.page);
  });
});

document.querySelector('#top-action-btn').addEventListener('click', () => {
  renderPage(currentPage);
});

renderPage('chat');
