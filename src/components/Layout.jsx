import React, { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { FileText, Upload, History, Settings, LogOut } from 'lucide-react'

const nav = [
  { id: 'upload', to: '/', label: 'Upload Invoice', icon: Upload },
  { id: 'history', to: '/history', label: 'History', icon: History },
  { id: 'settings', to: '/settings', label: 'Settings', icon: Settings },
]

export default function Layout() {
  const { user, logout } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-slate-900 text-slate-200 flex flex-col">
      <header className="bg-slate-800 border-b border-slate-700 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="h-8 w-8 text-teal-400" />
          <span className="font-bold text-lg text-white">evoiq Invoice</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-sm text-slate-400 truncate max-w-[180px]">{user?.email}</span>
          <button
            onClick={logout}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white transition flex items-center gap-2"
            title="Logout"
          >
            <LogOut size={18} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <nav className="bg-slate-800/50 border-b border-slate-700 px-4 flex gap-2">
        {nav.map(({ id, to, label, icon: Icon }) => (
          <NavLink
            key={id}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `px-4 py-3 flex items-center gap-2 text-sm font-medium border-b-2 transition ${
                isActive
                  ? 'border-teal-500 text-teal-400'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`
            }
          >
            <Icon size={18} />
            {label}
          </NavLink>
        ))}
      </nav>

      <main className="flex-1 p-6 overflow-auto">
        <Outlet />
      </main>
    </div>
  )
}
