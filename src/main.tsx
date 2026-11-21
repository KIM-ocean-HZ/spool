import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './ErrorBoundary';
import './styles/global.css';

// Settings are not read yet when any of this can show, so it follows the system language, the
// same way the app picks its first language (P22A: it used to be Chinese only).
const ZH = navigator.language.toLowerCase().startsWith('zh');
const say = (zh: string, en: string): string => (ZH ? zh : en);

// Surface unhandled promise rejections to the page so they don't get hidden inside
// async closures (capture path, store loads, tray invokes).
window.addEventListener('unhandledrejection', (e) => {
  console.error('[unhandled rejection]', e.reason);
  paintFatalIfRootEmpty(say('未处理的 Promise 拒绝', 'Unhandled promise rejection'), e.reason);
});

window.addEventListener('error', (e) => {
  console.error('[window error]', e.error ?? e.message);
  paintFatalIfRootEmpty(say('未捕获的脚本错误', 'Uncaught script error'), e.error ?? e.message);
});

function paintFatalIfRootEmpty(label: string, e: unknown): void {
  const root = document.getElementById('root');
  if (!root || root.childElementCount > 0) return;
  const msg = e instanceof Error ? `${e.message}\n\n${e.stack ?? ''}` : String(e);
  const safe = msg.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  root.innerHTML = `
    <div style="padding:24px;background:#faf7f0;color:#1c1a16;font-family:ui-monospace,monospace;min-height:100vh;">
      <div style="font-size:20px;margin-bottom:12px;color:#b3402f;">${label}</div>
      <pre style="background:#f3eee2;border:1px solid #d6cdb3;border-radius:6px;padding:12px;max-height:60vh;overflow:auto;font-size:11px;white-space:pre-wrap;word-break:break-word;">${safe}</pre>
    </div>
  `;
}

const root = document.getElementById('root');
if (!root) {
  document.body.innerHTML = `<div style="padding:24px;font-family:ui-monospace,monospace">${say(
    'index.html 中缺少 &lt;div id="root"&gt;',
    'index.html has no &lt;div id="root"&gt;',
  )}</div>`;
  throw new Error('root element missing');
}

// Pre-mount marker. If the user ever sees this stuck on screen it means React's
// createRoot/render is synchronously hanging. If they see blank instead — JS never
// reached this line and the Vite dev server is the problem.
root.textContent = say('【启动中】JS 已加载，正在挂载 React…', '[Starting] JS loaded, React is mounting…');

try {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  );
} catch (e) {
  paintFatalIfRootEmpty(say('React 挂载失败', 'React failed to mount'), e);
  throw e;
}
