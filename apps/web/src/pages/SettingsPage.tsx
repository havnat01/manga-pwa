import { BookOpen, CheckCircle2, Download, Globe, RotateCcw, Server, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { exportBackupJson, importBackupJson } from '../services/backup';
import { normalizeProxyUrl } from '../services/fetcher';
import {
  normalizeSourceBaseUrl,
  TRUYENQQ_BASE_URL,
  truyenqqSource,
} from '../sources/truyenqq';
import { exploreSessionCache } from './ExplorePage';
import { searchSessionCache } from './SearchPage';

export function SettingsPage() {
  const { settings, updateSettings } = useApp();

  const [domainInput, setDomainInput] = useState(settings.sourceBaseUrl);
  const [domainStatus, setDomainStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [testingDomain, setTestingDomain] = useState(false);

  const [proxyInput, setProxyInput] = useState(settings.proxyUrl);
  const [proxyStatus, setProxyStatus] = useState<{
    ok: boolean;
    message: string;
    hosts?: string[];
  } | null>(null);
  const [testingProxy, setTestingProxy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  useEffect(() => {
    setDomainInput(settings.sourceBaseUrl);
  }, [settings.sourceBaseUrl]);

  useEffect(() => {
    setProxyInput(settings.proxyUrl);
  }, [settings.proxyUrl]);

  const handleSaveDomain = async () => {
    try {
      const normalized = normalizeSourceBaseUrl(domainInput);
      await updateSettings({ sourceBaseUrl: normalized });
      setDomainInput(normalized);
      exploreSessionCache.clear();
      searchSessionCache.clear();
      setDomainStatus({ ok: true, message: `Đã lưu domain: ${normalized}` });
    } catch (err) {
      setDomainStatus({ ok: false, message: (err as Error).message });
    }
  };

  const handleResetDomain = async () => {
    setDomainInput(TRUYENQQ_BASE_URL);
    await updateSettings({ sourceBaseUrl: TRUYENQQ_BASE_URL });
    exploreSessionCache.clear();
    searchSessionCache.clear();
    setDomainStatus({ ok: true, message: `Đã đặt lại mặc định: ${TRUYENQQ_BASE_URL}` });
  };

  const handleTestDomain = async () => {
    setDomainStatus(null);
    let normalized: string;
    try {
      normalized = normalizeSourceBaseUrl(domainInput);
      setDomainInput(normalized);
    } catch (err) {
      setDomainStatus({ ok: false, message: (err as Error).message });
      return;
    }

    setTestingDomain(true);
    try {
      const list = await truyenqqSource.getByCategory(
        'latest',
        1,
        settings.proxyUrl,
        undefined,
        normalized
      );
      if (list.length === 0) {
        setDomainStatus({
          ok: false,
          message: `Kết nối được ${normalized} nhưng không tìm thấy truyện nào (cấu trúc HTML có thể khác).`,
        });
      } else {
        setDomainStatus({
          ok: true,
          message: `Kết nối thành công! Đọc được ${list.length} truyện từ ${normalized}.`,
        });
      }
    } catch (err) {
      const msg = (err as Error).message;
      const hint = msg.includes('ALLOWED_HOSTS')
        ? ' Hãy thêm domain này vào ALLOWED_HOSTS của Cloudflare Worker nếu tên miền không theo mẫu truyenqq*.'
        : '';
      setDomainStatus({ ok: false, message: `${msg}${hint}` });
    } finally {
      setTestingDomain(false);
    }
  };

  const handleSaveProxy = async () => {
    const normalized = normalizeProxyUrl(proxyInput);
    await updateSettings({ proxyUrl: normalized });
    exploreSessionCache.clear();
    searchSessionCache.clear();
    setProxyStatus({ ok: true, message: 'Đã lưu Proxy URL.' });
  };

  const handleTestProxy = async () => {
    const normalized = normalizeProxyUrl(proxyInput);
    if (!normalized) {
      setProxyStatus({ ok: false, message: 'Vui lòng nhập Proxy URL trước.' });
      return;
    }
    setTestingProxy(true);
    setProxyStatus(null);
    try {
      const res = await fetch(`${normalized}/health`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ok?: boolean; allowedHosts?: string[] };
      setProxyStatus({
        ok: Boolean(data.ok),
        message: 'Kết nối Micro-Proxy thành công!',
        hosts: data.allowedHosts,
      });
    } catch (err) {
      setProxyStatus({
        ok: false,
        message: `Không kết nối được: ${(err as Error).message}`,
      });
    } finally {
      setTestingProxy(false);
    }
  };

  const handleExport = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mangaflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('Đã tải xuống file sao lưu.');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const summary = await importBackupJson(text);
      exploreSessionCache.clear();
      searchSessionCache.clear();
      setBackupMsg(
        `Đã khôi phục: ${summary.bookmarks} truyện theo dõi, ${summary.history} lịch sử đọc.`
      );
    } catch (err) {
      setBackupMsg(`Lỗi khôi phục: ${(err as Error).message}`);
    }
    e.target.value = '';
  };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-lg sm:text-xl font-bold text-zinc-100">Cài đặt</h1>

      {/* 1. TruyenQQ Domain Settings */}
      <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm font-bold text-zinc-100">Domain TruyenQQ</h2>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Khi TruyenQQ đổi tên miền mới (vd: <code className="text-zinc-200">https://truyenqqmoi.com</code>),
          chỉ cần cập nhật domain tại đây để tiếp tục đọc bình thường mà vẫn giữ nguyên tủ truyện cũ.
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            inputMode="url"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder={TRUYENQQ_BASE_URL}
            className="flex-1 rounded-xl bg-zinc-950 border border-zinc-700/80 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSaveDomain()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
            >
              Lưu
            </button>
            <button
              type="button"
              disabled={testingDomain}
              onClick={() => void handleTestDomain()}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 disabled:opacity-50"
            >
              {testingDomain ? 'Đang kiểm tra...' : 'Kiểm tra'}
            </button>
            <button
              type="button"
              onClick={() => void handleResetDomain()}
              title="Khôi phục domain mặc định"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Mặc định</span>
            </button>
          </div>
        </div>

        {domainStatus && (
          <div
            className={`rounded-xl p-3 text-xs ${
              domainStatus.ok
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border border-rose-500/30 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-medium">
              {domainStatus.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{domainStatus.message}</span>
            </div>
          </div>
        )}
      </section>

      {/* 2. Micro-Proxy Settings */}
      <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm font-bold text-zinc-100">Micro-Proxy (Vercel / Cloudflare Worker)</h2>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Khi deploy trên Vercel, mặc định dùng <code className="text-zinc-200">/api</code> cùng domain.
          Khi chạy local qua Vite dev server, mặc định dùng <code className="text-zinc-200">/proxy-api</code>.
          Bạn cũng có thể đổi sang URL Cloudflare Worker riêng nếu muốn tách băng thông ảnh.
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={proxyInput}
            onChange={(e) => setProxyInput(e.target.value)}
            placeholder="/api hoặc /proxy-api hoặc https://your-worker.workers.dev"
            className="flex-1 rounded-xl bg-zinc-950 border border-zinc-700/80 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleSaveProxy()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
            >
              Lưu
            </button>
            <button
              type="button"
              disabled={testingProxy}
              onClick={() => void handleTestProxy()}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
            >
              {testingProxy ? 'Đang kiểm tra...' : 'Kiểm tra'}
            </button>
          </div>
        </div>

        {proxyStatus && (
          <div
            className={`rounded-xl p-3 text-xs space-y-1 ${
              proxyStatus.ok
                ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border border-rose-500/30 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-medium">
              {proxyStatus.ok && <CheckCircle2 className="w-4 h-4" />}
              <span>{proxyStatus.message}</span>
            </div>
            {proxyStatus.hosts && (
              <p className="text-emerald-300/80">
                ALLOWED_HOSTS: {proxyStatus.hosts.join(', ') || '(trống)'}
              </p>
            )}
          </div>
        )}
      </section>

      {/* 3. Reader Settings */}
      <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm font-bold text-zinc-100">Trình đọc truyện</h2>
        </div>

        <label className="flex items-start justify-between gap-4 cursor-pointer select-none">
          <div className="space-y-1">
            <div className="text-sm font-medium text-zinc-100">
              Bỏ trang đầu và trang cuối
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Tự động ẩn trang đầu tiên và trang cuối cùng của mỗi chương (thường là banner quảng cáo
              trên TruyenQQ). Tắt tùy chọn này nếu chương có ít ảnh hoặc bị mất trang nội dung.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.skipFirstAndLastPage}
            onClick={() =>
              void updateSettings({ skipFirstAndLastPage: !settings.skipFirstAndLastPage })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              settings.skipFirstAndLastPage ? 'bg-indigo-600' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                settings.skipFirstAndLastPage ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </label>
      </section>

      {/* 4. Export / Import Backup */}
      <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-4 space-y-3">
        <h2 className="text-sm font-bold text-zinc-100">Sao lưu dữ liệu (Export / Import)</h2>
        <p className="text-xs text-zinc-400">
          Xuất tủ truyện và lịch sử đọc ra file JSON để chuyển sang điện thoại hoặc máy tính khác.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
          >
            <Download className="w-4 h-4" />
            <span>Xuất file sao lưu (.json)</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>Nhập từ file JSON</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImport(e)}
              className="hidden"
            />
          </label>
        </div>

        {backupMsg && <p className="text-xs text-emerald-300">{backupMsg}</p>}
      </section>
    </div>
  );
}
