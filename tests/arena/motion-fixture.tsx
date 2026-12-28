// Test-only client harness. Bundled to a temporary directory, never shipped.
import { createRoot } from 'react-dom/client';
import { GameTable } from '../../src/components/GameTable';
import type { RoomView } from '../../src/lib/api-types';
declare global {
  interface Window {
    arenaFixture: RoomView;
    arenaUpdate: (view: RoomView) => void;
    arenaActions: Record<string, unknown>[];
  }
}
const root = createRoot(document.getElementById('root')!);
window.arenaActions = [];
window.arenaUpdate = (view) => root.render(<GameTable view={view} act={async(action)=>{window.arenaActions.push(action);return true;}} notify={()=>{}} pendingAction={null}/>);
window.arenaUpdate(window.arenaFixture);
