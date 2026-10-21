import { Sun } from 'lucide-react';
import { useSolarStore, type SolarTab } from '../../store/solarStore';
export default function SolarOpenButton({ tab = 'realtime', label = '太阳与空间天气 · 历史与分析' }: { tab?: SolarTab; label?: string }) {
  return <button onClick={() => useSolarStore.getState().show(tab)} style={{ display:'flex',alignItems:'center',gap:7,width:'100%',padding:'9px 8px',marginBottom:12,border:'1px solid var(--border-2)',background:'var(--bg-2)',color:'var(--accent-hi)',cursor:'pointer',borderRadius:0,fontSize:12 }}><Sun size={16}/>{label}</button>;
}
