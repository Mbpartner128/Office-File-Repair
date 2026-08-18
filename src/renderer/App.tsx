import { useEffect } from 'react'
import { useAppStore } from './store/useAppStore'
import { Sidebar } from './components/Sidebar'
import { HomeScreen } from './screens/HomeScreen'
import { RepairScreen } from './screens/RepairScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { LicenseScreen } from './screens/LicenseScreen'

export function App(): React.JSX.Element {
  const view = useAppStore((s) => s.view)
  const initLanguage = useAppStore((s) => s.initLanguage)

  useEffect(() => {
    void initLanguage()
  }, [initLanguage])

  return (
    <div className="flex h-screen bg-white text-gray-900">
      <Sidebar />
      <main className="flex-1 overflow-hidden">
        {view === 'home' && <HomeScreen />}
        {view === 'repair' && <RepairScreen />}
        {view === 'history' && <HistoryScreen />}
        {view === 'settings' && <SettingsScreen />}
        {view === 'license' && <LicenseScreen />}
      </main>
    </div>
  )
}
