const { chromium } = require('playwright');

let browser = null;
let page = null;

const normalizeUrl = (url) => {
  const trimmed = String(url || '').trim();

  if (!trimmed) {
    throw new Error('URL을 입력하세요.');
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  return `https://${trimmed}`;
};

const ensurePage = async () => {
  if (!browser) {
    browser = await chromium.launch({
      headless: false,
      args: ['--start-maximized'],
    });
  }

  if (!page || page.isClosed()) {
    page = await browser.newPage({
      viewport: {
        width: 1366,
        height: 768,
      },
    });
  }

  return page;
};

const closeBrowser = async () => {
  if (page && !page.isClosed()) {
    await page.close();
  }

  if (browser) {
    await browser.close();
  }

  page = null;
  browser = null;
};

const handleCommand = async (type, payload = {}) => {
  if (type === 'ping') {
    let version = 'unknown';

    try {
      version = require('playwright/package.json').version;
    } catch {
      version = 'unknown';
    }

    return {
      ok: true,
      message: '브라우저 worker가 정상 응답했습니다.',
      version,
    };
  }

  if (type === 'open') {
    await ensurePage();

    return {
      ok: true,
      message: '브라우저를 열었습니다.',
    };
  }

  if (type === 'goto') {
    const targetPage = await ensurePage();
    const url = normalizeUrl(payload.url);

    await targetPage.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    return {
      ok: true,
      message: '페이지에 접속했습니다.',
      title: await targetPage.title(),
      url: targetPage.url(),
    };
  }

  if (type === 'screenshot') {
    const targetPage = await ensurePage();

    const buffer = await targetPage.screenshot({
      fullPage: false,
      type: 'png',
    });

    return {
      ok: true,
      message: '화면 캡처를 완료했습니다.',
      title: await targetPage.title(),
      url: targetPage.url(),
      image: `data:image/png;base64,${buffer.toString('base64')}`,
    };
  }

  if (type === 'click') {
    const targetPage = await ensurePage();
    const selector = String(payload.selector || '').trim();

    if (!selector) throw new Error('클릭할 CSS 선택자를 입력하세요.');

    await targetPage.locator(selector).first().click({ timeout: 15000 });

    return {
      ok: true,
      message: `요소를 클릭했습니다: ${selector}`,
      title: await targetPage.title(),
      url: targetPage.url(),
    };
  }

  if (type === 'type') {
    const targetPage = await ensurePage();
    const selector = String(payload.selector || '').trim();
    const text = String(payload.text || '');

    if (!selector) throw new Error('입력할 CSS 선택자를 입력하세요.');
    if (!text) throw new Error('입력할 내용을 작성하세요.');

    await targetPage.locator(selector).first().fill(text, { timeout: 15000 });

    return {
      ok: true,
      message: `텍스트 입력을 완료했습니다: ${selector}`,
      title: await targetPage.title(),
      url: targetPage.url(),
    };
  }

  if (type === 'scroll') {
    const targetPage = await ensurePage();
    const amount = Number(payload.amount || 600);

    if (!Number.isFinite(amount) || Math.abs(amount) > 10000) {
      throw new Error('스크롤 값은 -10000부터 10000 사이여야 합니다.');
    }

    await targetPage.mouse.wheel(0, amount);

    return {
      ok: true,
      message: `${amount}px 스크롤했습니다.`,
      title: await targetPage.title(),
      url: targetPage.url(),
    };
  }

  if (type === 'close') {
    await closeBrowser();

    return {
      ok: true,
      message: '브라우저를 닫았습니다.',
    };
  }

  if (type === 'shutdown') {
    await closeBrowser();

    return {
      ok: true,
      message: '브라우저 worker를 종료합니다.',
    };
  }

  throw new Error(`알 수 없는 브라우저 명령입니다: ${type}`);
};

process.on('message', async (message) => {
  if (!message || !message.id) return;

  const { id, type, payload } = message;

  try {
    const result = await handleCommand(type, payload);

    process.send({
      id,
      result,
    });

    if (type === 'shutdown') {
      process.exit(0);
    }
  } catch (error) {
    process.send({
      id,
      result: {
        ok: false,
        error: error.message || String(error),
      },
    });
  }
});

process.on('disconnect', async () => {
  await closeBrowser();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await closeBrowser();
  process.exit(0);
});

process.on('SIGINT', async () => {
  await closeBrowser();
  process.exit(0);
});
