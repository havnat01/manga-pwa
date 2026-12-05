import { CheckCircle2, Cloud, LogOut, RefreshCw, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { DEFAULT_GOOGLE_CLIENT_ID } from '../services/db';
import { formatRelativeTime } from '../sources/chapters';

function GoogleLogoIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function GoogleSyncSection() {
  const {
    settings,
    updateSettings,
    googleUser,
    syncStatus,
    syncError,
    lastSyncedAt,
    signInGoogle,
    signOutGoogleAccount,
    syncNow,
  } = useApp();

  const [syncSummary, setSyncSummary] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const effectiveClientId = (settings.googleClientId || DEFAULT_GOOGLE_CLIENT_ID).trim();

  const handleSignIn = async () => {
    setSyncSummary(null);
    setSigningIn(true);
    try {
      await signInGoogle(effectiveClientId);
      setSyncSummary('Đăng nhập và đồng bộ thành công!');
    } catch {
      // Error is exposed via syncError
    } finally {
      setSigningIn(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncSummary(null);
    const res = await syncNow(true);
    if (res) {
      setSyncSummary(
        `Đã đồng bộ ${res.mergedBookmarks} truyện theo dõi & ${res.mergedHistory} lịch sử đọc.`
      );
    }
  };

  return (
    <section className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cloud className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm font-bold text-zinc-100">
            Đồng bộ tài khoản Google (Google Drive)
          </h2>
        </div>
        {googleUser && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300">
            <CheckCircle2 className="w-3 h-3" />
            Đã kết nối
          </span>
        )}
      </div>

      <p className="text-xs text-zinc-400 leading-relaxed">
        Đăng nhập bằng tài khoản Google để tự động đồng bộ tủ truyện theo dõi, lịch sử đọc và tiến
        độ chương giữa điện thoại và máy tính qua thư mục riêng tư trên Google Drive.
      </p>

      {googleUser ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-zinc-950/80 border border-zinc-800 p-3">
            <div className="flex items-center gap-3 min-w-0">
              {googleUser.picture ? (
                <img
                  src={googleUser.picture}
                  alt={googleUser.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-sm font-bold text-indigo-200 shrink-0">
                  {googleUser.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-100 truncate">
                  {googleUser.name}
                </div>
                <div className="text-xs text-zinc-400 truncate">{googleUser.email}</div>
                {lastSyncedAt && (
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    Đồng bộ lần cuối: {formatRelativeTime(lastSyncedAt)}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncStatus === 'syncing'}
                onClick={() => void handleSyncNow()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                <span>{syncStatus === 'syncing' ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}</span>
              </button>

              <button
                type="button"
                onClick={signOutGoogleAccount}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>

          <label className="flex items-start justify-between gap-4 cursor-pointer select-none pt-1">
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-zinc-200">Tự động đồng bộ</div>
              <p className="text-[11px] text-zinc-400">
                Tự động đồng bộ khi mở app và sau khi bạn thêm/xóa truyện hoặc đọc chương mới.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoSync !== false}
              onClick={() => void updateSettings({ autoSync: settings.autoSync === false })}
              className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                settings.autoSync !== false ? 'bg-indigo-600' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  settings.autoSync !== false ? 'translate-x-5.5' : 'translate-x-1'
                }`}
              />
            </button>
          </label>
        </div>
      ) : (
        <div className="space-y-3">
          <button
            type="button"
            disabled={signingIn || syncStatus === 'syncing' || !effectiveClientId}
            onClick={() => void handleSignIn()}
            className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-100 disabled:opacity-50 text-xs sm:text-sm font-semibold text-zinc-900 shadow-sm transition-colors"
          >
            <GoogleLogoIcon />
            <span>
              {signingIn || syncStatus === 'syncing'
                ? 'Đang đăng nhập...'
                : 'Đăng nhập bằng Google'}
            </span>
          </button>

          {!effectiveClientId && (
            <p className="text-xs text-amber-300/90">
              Chưa cấu hình biến môi trường{' '}
              <code className="text-zinc-200">VITE_GOOGLE_CLIENT_ID</code>.
            </p>
          )}
        </div>
      )}

      {syncSummary && !syncError && (
        <div className="rounded-xl p-2.5 text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{syncSummary}</span>
        </div>
      )}

      {syncError && (
        <div className="rounded-xl p-2.5 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-200 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}
    </section>
  );
}
