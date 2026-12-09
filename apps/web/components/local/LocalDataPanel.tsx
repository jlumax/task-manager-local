'use client';

import { useEffect, useRef, useState } from 'react';
import { Archive, Bot, Database, FileText, HardDrive, ShieldCheck, Upload, X } from 'lucide-react';
import { useTaskStore } from '@/store/taskStore';
import { executeLocalAgentCommand } from '@/lib/local-agent-tools';
import {
  downloadMarkdownExport,
  downloadZipBackup,
  getLocalStorageStatus,
  readLocalBackup,
  requestPersistentStorage,
  restoreLocalBackup,
} from '@/lib/local-backup';

function formatBytes(value: number) {
  if (!value) return '0 MB';
  return `${(value / 1024 / 1024).toFixed(value > 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

function fetchLocalAgent(path: string, options: RequestInit) {
  return fetch(`http://127.0.0.1:17686${path}`, {
    ...options,
    targetAddressSpace: 'loopback',
  } as RequestInit);
}

export default function LocalDataPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const exportToMarkdown = useTaskStore((state) => state.exportToMarkdown);
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState({ usage: 0, quota: 0, persistent: false });
  const [message, setMessage] = useState('');
  const [agentToken, setAgentToken] = useState('');
  const [agentMessage, setAgentMessage] = useState('尚未连接桌面 Agent');
  const lastBackupAt = typeof window === 'undefined' ? null : localStorage.getItem('task-manager-last-backup-at');

  useEffect(() => {
    if (!agentToken) return;
    let stopped = false;
    const controller = new AbortController();
    const headers = { 'X-TaskDada-Browser-Token': agentToken };
    const poll = async () => {
      while (!stopped) {
        try {
          const response = await fetchLocalAgent('/v1/browser/next', {
            headers,
            cache: 'no-store',
            signal: controller.signal,
          });
          if (response.status === 204) continue;
          if (!response.ok) throw new Error('桌面连接已断开');
          const command = await response.json() as { id: string; tool: string; args: Record<string, unknown> };
          let result: unknown;
          let error: string | undefined;
          try {
            result = await executeLocalAgentCommand(command);
          } catch (cause) {
            error = cause instanceof Error ? cause.message : '操作失败';
          }
          const reply = await fetchLocalAgent('/v1/browser/result', {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: command.id, result, error }),
            signal: controller.signal,
          });
          if (!reply.ok) throw new Error('无法向桌面连接器返回操作结果');
        } catch {
          if (!stopped) {
            setAgentToken('');
            setAgentMessage('连接已断开，请确认桌面助手正在运行后重新连接');
          }
          break;
        }
      }
    };
    void poll();
    return () => {
      stopped = true;
      controller.abort();
      void fetchLocalAgent('/v1/browser/disconnect', {
        method: 'POST',
        headers,
        keepalive: true,
      }).catch(() => {});
    };
  }, [agentToken]);

  const connectAgent = async () => {
    setAgentMessage('正在连接桌面助手…');
    try {
      const response = await fetchLocalAgent('/v1/browser/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: crypto.randomUUID() }),
      });
      if (!response.ok) throw new Error('桌面助手拒绝了连接');
      const body = await response.json() as { token: string };
      setAgentToken(body.token);
      setAgentMessage('已连接；现在可以在 Codex 或 Claude Code 中操作任务');
    } catch {
      let permissionDenied = false;
      try {
        const permission = await navigator.permissions.query({ name: 'loopback-network' as PermissionName });
        permissionDenied = permission.state === 'denied';
      } catch { /* 浏览器未实现该权限查询 */ }
      setAgentMessage(permissionDenied
        ? '浏览器已阻止本机连接；请在本站设置中允许“本地网络访问”后重试'
        : '无法连接。请确认桌面助手正在运行，并允许浏览器访问本机网络');
    }
  };

  useEffect(() => {
    if (open) getLocalStorageStatus().then(setStatus);
  }, [open]);

  if (!open) return null;

  const handleRestore = async (file?: File) => {
    if (!file) return;
    if (!window.confirm('导入将覆盖当前本地数据。建议先导出一份备份，是否继续？')) return;
    try {
      setMessage('正在校验并恢复备份…');
      const backup = await readLocalBackup(file);
      await restoreLocalBackup(backup);
      setMessage('恢复完成，正在重新加载…');
      window.setTimeout(() => window.location.reload(), 500);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '恢复失败');
    }
  };

  return (
    <div className="local-modal-backdrop" onClick={onClose}>
      <section className="local-data-panel" onClick={(event) => event.stopPropagation()} aria-modal="true" role="dialog" aria-label="本地数据">
        <header>
          <div>
            <span className="local-kicker">DATA CUSTODY</span>
            <h2>本地数据</h2>
          </div>
          <button className="local-icon-button" onClick={onClose} aria-label="关闭"><X size={18} /></button>
        </header>

        <div className="local-storage-card">
          <div className="local-storage-icon"><HardDrive size={22} /></div>
          <div>
            <strong>{formatBytes(status.usage)} 已使用</strong>
            <span>浏览器可用空间 {formatBytes(status.quota)}</span>
          </div>
          <span className={`local-persistence ${status.persistent ? 'active' : ''}`}>
            {status.persistent ? '已保护' : '标准存储'}
          </span>
        </div>

        <div className="local-data-grid">
          <button onClick={() => downloadZipBackup().then(() => setMessage('ZIP 备份已下载'))}>
            <Archive size={19} /><strong>导出 ZIP</strong><span>JSON 数据与原始图片打包</span>
          </button>
          <button onClick={() => {
            downloadMarkdownExport(exportToMarkdown());
            setMessage('Markdown 文件已下载');
          }}>
            <FileText size={19} /><strong>导出 Markdown</strong><span>便于阅读和文本迁移</span>
          </button>
          <button onClick={() => fileRef.current?.click()}>
            <Upload size={19} /><strong>恢复备份</strong><span>支持 JSON 或 ZIP</span>
          </button>
          <button onClick={async () => {
            const persistent = await requestPersistentStorage();
            setStatus((current) => ({ ...current, persistent }));
            setMessage(persistent ? '已获得持久存储保护' : '浏览器未授予持久存储，请定期备份');
          }}>
            <ShieldCheck size={19} /><strong>保护本地数据</strong><span>请求浏览器不自动清理</span>
          </button>
        </div>

        <div className="local-agent-card">
          <Bot size={20} aria-hidden="true" />
          <div>
            <strong>桌面 Agent</strong>
            <span>{agentMessage}</span>
          </div>
          <button type="button" onClick={agentToken ? () => { setAgentToken(''); setAgentMessage('已断开桌面 Agent'); } : connectAgent}>
            {agentToken ? '断开连接' : '连接'}
          </button>
        </div>

        <input ref={fileRef} hidden type="file" accept=".json,.zip,application/json,application/zip" onChange={(event) => handleRestore(event.target.files?.[0])} />
        <footer>
          <Database size={15} />
          <span>{lastBackupAt ? `上次备份 ${new Date(lastBackupAt).toLocaleString('zh-CN')}` : '尚未备份，建议现在导出一份 ZIP'}</span>
        </footer>
        {message && <p className="local-data-message">{message}</p>}
      </section>
    </div>
  );
}
