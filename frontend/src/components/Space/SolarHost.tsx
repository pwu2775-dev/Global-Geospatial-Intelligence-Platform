import { lazy, Suspense } from 'react';
import ErrorBoundary from '../common/ErrorBoundary';
import { useSolarStore } from '../../store/solarStore';
const SolarWorkspace = lazy(() => import('./SolarWorkspace'));
export default function SolarHost(){const open=useSolarStore(s=>s.open);return open?<Suspense fallback={<div role="status">正在加载太阳分析工作区…</div>}><ErrorBoundary variant="layers" label="太阳与空间天气"><SolarWorkspace/></ErrorBoundary></Suspense>:null;}
