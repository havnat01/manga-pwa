import { BookMarked, Compass, Search, Settings } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useApp } from '../context/AppContext';

const NAV_ITEMS = [
  { to: '/', label: 'Khám phá', icon: Compass },
  { to: '/search', label: 'Tìm kiếm', icon: Search },
  { to: '/library', label: 'Tủ truyện', icon: BookMarked },
  { to: '/settings', label: 'Cài đặt', icon: Settings },
];

export function Layout() {
  const { googleUser, syncStatus } = useApp();

  return (
    <div className="min-h-dvh flex flex-col bg-[#0b0b0f] text-zinc-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 pt-safe bg-[#0b0b0f]/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <NavLink to="/" className="flex items-center gap-2 font-bold text-base tracking-tight">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white text-sm font-extrabold">
              M
            </span>
            <span>MangaFlow</span>
          </NavLink>

          <div className="flex items-center gap-2">
            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-indigo-600/20 text-indigo-300'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>

            {googleUser && (
              <NavLink
                to="/settings"
                title={`Đã đăng nhập: ${googleUser.email}`}
                className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full bg-zinc-900 border border-zinc-800 hover:border-zinc-700 transition-colors"
              >
                {googleUser.picture ? (
                  <img
                    src={googleUser.picture}
                    alt={googleUser.name}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-indigo-600/40 text-indigo-200 text-xs font-bold flex items-center justify-center">
                    {googleUser.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span
                  className={`w-2 h-2 rounded-full ${
                    syncStatus === 'syncing'
                      ? 'bg-amber-400 animate-pulse'
                      : syncStatus === 'error'
                      ? 'bg-rose-400'
                      : 'bg-emerald-400'
                  }`}
                />
              </NavLink>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-4 py-4 pb-nav-safe md:pb-8">
        <Outlet />
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Điều hướng chính"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 pb-safe bg-[#0b0b0f]/95 backdrop-blur-md border-t border-zinc-800/80"
      >
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-indigo-400' : 'text-zinc-400 active:text-zinc-200'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
