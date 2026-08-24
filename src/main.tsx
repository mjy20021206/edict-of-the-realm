import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/app/styles.css'
import App from '@/app/App'
import { runSelfTest } from './lib/selfTest'
import { runLlmSelfTest, runLlmAsyncTest } from './lib/llmSelfTest'

// 开发模式跑自测，结果打 console
if (import.meta.env.DEV) {
  try {
    const { ok, results } = runSelfTest();
    console.log(`%c[SelfTest 状态层] ${ok ? 'ALL PASS' : 'SOME FAIL'}`, 'color:#c9a951;font-weight:bold');
    results.forEach((r) => console.log(r));

    const ls = runLlmSelfTest();
    console.log(`%c[LlmSelfTest 网关同步] ${ls.ok ? 'ALL PASS' : 'SOME FAIL'}`, 'color:#c9a951;font-weight:bold');
    ls.results.forEach((r) => console.log(r));

    runLlmAsyncTest().then((la) => {
      console.log(`%c[LlmSelfTest 网关异步] ${la.ok ? 'ALL PASS' : 'SOME FAIL'}`, 'color:#c9a951;font-weight:bold');
      la.results.forEach((r) => console.log(r));
    });
  } catch (e) {
    console.error('[SelfTest] 异常:', e);
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
