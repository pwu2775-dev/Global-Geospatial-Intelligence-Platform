import { lazy, Suspense } from 'react';
import ErrorBoundary from '../common/ErrorBoundary';
import { useSolarStore } from '../../store/solarStore';
import { useCatalog } from '../../i18n/catalog';
import { SOLAR_WORKSPACE_TEXT } from '../../i18n/catalogs/solarWorkspaceUi';
const SolarWorkspace = lazy(() => import('./SolarWorkspace'));
export default function SolarHost(){
  const tx=useCatalog(SOLAR_WORKSPACE_TEXT,'solarWorkspace');
  const open=useSolarStore(s=>s.open);
  return open?<Suspense fallback={<div role="status">{tx('hostLoading')}</div>}><ErrorBoundary variant="layers" label={tx('hostErrorLabel')}><SolarWorkspace/></ErrorBoundary></Suspense>:null;
}
