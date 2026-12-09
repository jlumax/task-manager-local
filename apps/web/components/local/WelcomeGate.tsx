'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, HardDrive, ListTodo, NotebookText, ChartNoAxesGantt } from 'lucide-react';
import { useTaskStore } from '@/store/taskStore';

const WELCOME_SEEN_KEY = 'taskdada-local-welcome-seen-v1';

export default function WelcomeGate({ children }: { children: ReactNode }) {
  const [entered, setEntered] = useState<boolean | null>(null);
  const theme = useTaskStore((state) => state.theme);

  useEffect(() => {
    try {
      setEntered(localStorage.getItem(WELCOME_SEEN_KEY) === 'true');
    } catch {
      setEntered(false);
    }
  }, []);

  useEffect(() => {
    if (entered === false) document.documentElement.setAttribute('data-theme', theme);
  }, [entered, theme]);

  if (entered === null) return <div className="local-loading"><span />正在打开应用…</div>;
  if (entered) return <>{children}</>;

  const enter = () => {
    try { localStorage.setItem(WELCOME_SEEN_KEY, 'true'); } catch { /* 当前会话仍可使用 */ }
    setEntered(true);
  };

  return (
    <main className="license-gate welcome-gate">
      <div className="license-gate-glow" aria-hidden="true" />
      <section className="license-intro" aria-labelledby="welcome-title">
        <span className="license-kicker">TASKDADA · LOCAL EDITION</span>
        <h1 id="welcome-title">把任务和每一步进展，<br className="welcome-title-break" />留在自己手里</h1>
        <p>记录任务、标记优先级和截止时间，再用笔记卡片与甘特图回看一路走来的进展。</p>
        <div className="license-promises">
          <span><ListTodo size={18} /><strong>推进任务</strong><small>重点与期限一眼可见</small></span>
          <span><NotebookText size={18} /><strong>回顾进展</strong><small>任务历史变成笔记</small></span>
          <span><HardDrive size={18} /><strong>本地保存</strong><small>建议定期导出备份</small></span>
        </div>
      </section>
      <section className="license-form-panel" aria-labelledby="welcome-heading">
        <div className="license-seal" aria-hidden="true"><ChartNoAxesGantt size={28} /></div>
        <span className="license-serial">TASK MANAGER · LOCAL EDITION</span>
        <h2 id="welcome-heading">欢迎使用 TaskDada</h2>
        <p>无需激活码。点击下方按钮即可开始使用。</p>
        <button type="button" onClick={enter}>进入使用<ArrowRight size={18} /></button>
        <small className="license-support">任务数据仅保存在当前浏览器，请定期导出 ZIP 备份。</small>
      </section>
    </main>
  );
}
