import { useEffect } from 'react';
import { Toolbar } from './components/Toolbar';
import { SidebarPalette } from './components/SidebarPalette';
import { EngineeringCanvas } from './components/EngineeringCanvas';
import { IsometricBuildingCanvas } from './components/IsometricBuildingCanvas';
import { PropertiesPanel } from './components/PropertiesPanel';
import { BomModal } from './components/BomModal';
import { ComprehensiveReportModal } from './components/ComprehensiveReportModal';
import { FacilitySetupModal } from './components/FacilitySetupModal';
import { AuthGateModal } from './components/AuthGateModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { DeviceCatalogPage } from './components/DeviceCatalogPage';
import { EntityMapPage } from './components/EntityMapPage';
import { ExteriorBuildingDesignerPage } from './components/ExteriorBuildingDesignerPage';
import { InterBuildingDiagramPage } from './components/InterBuildingDiagramPage';
import { NetworkScanPage } from './components/NetworkScanPage';
import { ReportWizardPage } from './components/ReportWizardPage';
import { SiteHandoverFormPage } from './components/SiteHandoverFormPage';
import { DeviceSpecSheetModal } from './components/DeviceSpecSheetModal';
import { NetworkPointTestModal } from './components/NetworkPointTestModal';
import { PrintOptionsModal } from './components/PrintOptionsModal';
import { BlueprintPrintSheet } from './components/BlueprintPrintSheet';
import {
  getSelectionSets,
  usePlannerStore,
  userHasPermission,
} from './store/usePlannerStore';

export function App() {
  const activePage = usePlannerStore((s) => s.activePage);
  const floorplanViewMode = usePlannerStore((s) => s.floorplanViewMode);
  const currentUser = usePlannerStore((s) => s.currentUser);
  const authChecked = usePlannerStore((s) => s.authChecked);
  const workspaceReady = usePlannerStore((s) => s.workspaceReady);
  const showPaletteSidebar = usePlannerStore((s) => s.showPaletteSidebar);
  const showPropertiesSidebar = usePlannerStore((s) => s.showPropertiesSidebar);
  const isBomModalOpen = usePlannerStore((s) => s.isBomModalOpen);
  const isEntityReportModalOpen = usePlannerStore((s) => s.isEntityReportModalOpen);
  const isFacilityModalOpen = usePlannerStore((s) => s.isFacilityModalOpen);
  const hasCompletedSetup = usePlannerStore((s) => s.hasCompletedSetup);
  const isAdminPanelOpen = usePlannerStore((s) => s.isAdminPanelOpen);
  const isPrintModalOpen = usePlannerStore((s) => s.isPrintModalOpen);
  const hasInspectedSpec = usePlannerStore((s) => Boolean(s.inspectedSpecTarget));
  const hasNetworkPointTest = usePlannerStore((s) => Boolean(s.networkPointTestTarget));

  useEffect(() => {
    void usePlannerStore.getState().initializeSession();
  }, []);

  useEffect(() => {
    if (!currentUser || !workspaceReady) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (usePlannerStore.getState().activePage === 'networkScan') return;
      void usePlannerStore.getState().loadNetworkStatus({ light: true });
    }, 15000);
    return () => clearInterval(id);
  }, [currentUser, workspaceReady]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        const store = usePlannerStore.getState();
        const hasOpenModal =
          store.isBomModalOpen ||
          store.isEntityReportModalOpen ||
          store.isPrintModalOpen ||
          store.isFacilityModalOpen ||
          store.isAdminPanelOpen ||
          Boolean(store.inspectedSpecTarget) ||
          Boolean(store.networkPointTestTarget) ||
          Boolean(store.activeLocalModalId);
        if (hasOpenModal) {
          store.closeAllModals();
        } else if (store.toolMode !== 'select' || store.cableDraft || store.wallStartPoint || store.calibrationPoints.length > 0) {
          store.cancelActiveDraft();
          store.setToolMode('select');
        } else if (getSelectionSets(store).totalCount > 0) {
          store.clearSelection();
        }
        return;
      }

      if (isInput) return;

      const store = usePlannerStore.getState();
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        store.toggleBothSidebars();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (store.isPlanLocked) {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        if (e.shiftKey) {
          store.redo();
        } else {
          store.undo();
        }
        return;
      }

      if (
        store.activePage === 'canvas' &&
        store.floorplanViewMode === '2d' &&
        store.toolMode === 'select' &&
        !store.isPlanLocked &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const sel = getSelectionSets(store);
        if (sel.totalCount >= 2 && userHasPermission(store.currentUser, 'workspace:design')) {
          e.preventDefault();
          const step = e.shiftKey ? 2 : 10;
          const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
          const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
          store.moveSelectedItems(dx, dy, true);
          return;
        }
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (store.isPlanLocked) {
          if (getSelectionSets(store).totalCount > 0) e.preventDefault();
          return;
        }
        if (!userHasPermission(store.currentUser, 'workspace:design')) return;
        if (getSelectionSets(store).totalCount > 0) {
          e.preventDefault();
          store.deleteSelected();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const isAppWorkspaceMounted = Boolean(authChecked && currentUser && workspaceReady);

  // Single mutually-exclusive global modal slot: guarantees ZERO overlapping modal windows at any time!
  const activeGlobalModal:
    | 'facility'
    | 'admin'
    | 'networkPointTest'
    | 'specSheet'
    | 'print'
    | 'entityReport'
    | 'bom'
    | null = !isAppWorkspaceMounted
    ? null
    : isFacilityModalOpen || !hasCompletedSetup
    ? 'facility'
    : isAdminPanelOpen
    ? 'admin'
    : hasNetworkPointTest
    ? 'networkPointTest'
    : hasInspectedSpec
    ? 'specSheet'
    : isPrintModalOpen
    ? 'print'
    : isEntityReportModalOpen
    ? 'entityReport'
    : isBomModalOpen
    ? 'bom'
    : null;

  return (
    <>
      {isAppWorkspaceMounted && (
        <div className="print-app-shell flex h-screen w-screen flex-col overflow-hidden bg-slate-100 text-black">
          <Toolbar />
          {activePage === 'canvas' && (
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* In RTL, first flex child sits on the Right */}
              {showPaletteSidebar && <SidebarPalette />}
              {/* Center Konva Engineering Canvas (2D CAD or 2.5D Isometric Building) */}
              {floorplanViewMode === 'iso25d' ? (
                <IsometricBuildingCanvas />
              ) : (
                <EngineeringCanvas />
              )}
              {/* In RTL, last flex child sits on the Left */}
              {showPropertiesSidebar && <PropertiesPanel />}
            </div>
          )}
          {activePage === 'exteriorPlan' && <ExteriorBuildingDesignerPage />}
          {activePage === 'entityMap' && <EntityMapPage />}
          {activePage === 'campus' && <InterBuildingDiagramPage />}
          {activePage === 'catalog' && <DeviceCatalogPage />}
          {activePage === 'networkScan' && <NetworkScanPage />}
          {activePage === 'reportWizard' && <ReportWizardPage />}
          {activePage === 'siteHandover' && <SiteHandoverFormPage />}
        </div>
      )}
      {activeGlobalModal === 'bom' && <BomModal />}
      {activeGlobalModal === 'entityReport' && <ComprehensiveReportModal />}
      {activeGlobalModal === 'facility' && <FacilitySetupModal />}
      {activeGlobalModal === 'admin' && <AdminPanelModal />}
      {activeGlobalModal === 'specSheet' && <DeviceSpecSheetModal />}
      {activeGlobalModal === 'networkPointTest' && <NetworkPointTestModal />}
      {activeGlobalModal === 'print' && <PrintOptionsModal />}
      <AuthGateModal />
      {isAppWorkspaceMounted && <BlueprintPrintSheet />}
    </>
  );
}

export default App;
