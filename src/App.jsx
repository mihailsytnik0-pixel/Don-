import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchOverview,
  fetchBuildingApartments,
  fetchApartmentDetail,
  fetchBuildingReportData,
  fetchChangelog,
  getOfflineQueueCount,
  replacePhotoImage,
  syncOfflineQueue,
  updateApartment,
} from './api.js';
import {
  addActivityLog,
  getPermissions,
  loadRecentApartments,
  loadSettings,
  pushRecentApartment,
  recordFlagSnapshot,
  resolveAccessState,
  saveSettings,
} from './utils.js';
import BuildingOverview from './components/BuildingOverview.jsx';
import ApartmentGrid from './components/ApartmentGrid.jsx';
import ApartmentDetail from './components/ApartmentDetail.jsx';
import LightboxModal from './components/LightboxModal.jsx';
import PrintReportModal from './components/PrintReportModal.jsx';
import PhotoAnnotatorModal from './components/PhotoAnnotatorModal.jsx';
import GlobalSearchModal from './components/GlobalSearchModal.jsx';
import IssuesFeedModal from './components/IssuesFeedModal.jsx';
import AnalyticsModal from './components/AnalyticsModal.jsx';
import QrCodeModal from './components/QrCodeModal.jsx';
import SettingsBackupModal from './components/SettingsBackupModal.jsx';
import AccessLinksModal from './components/AccessLinksModal.jsx';
import ChangeTrackerModal from './components/ChangeTrackerModal.jsx';

function parseHash() {
  const hash = window.location.hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  const rawB = Number(params.get('korpus'));
  const bId = rawB === 3 ? 3 : 3;
  const kvRaw = params.get('kv') ? Number(params.get('kv')) : null;
  const kv = kvRaw && kvRaw >= 398 && kvRaw <= 614 ? kvRaw : null;
  return { bId, kv };
}

function writeHash(bId, kv) {
  const params = new URLSearchParams();
  params.set('korpus', String(bId));
  if (kv !== null && kv !== undefined) {
    params.set('kv', String(kv));
  }
  window.history.replaceState(null, '', `#${params.toString()}`);
}

function resolveBuildingByApt(aptNum) {
  if (aptNum >= 398 && aptNum <= 614) return 3;
  return null;
}

export default function App() {
  const initial = parseHash();
  const [settings, setSettings] = useState(() => loadSettings());
  const [accessState, setAccessState] = useState(() => resolveAccessState(loadSettings()));
  const permissions = getPermissions(settings, accessState);
  const [recentApartments, setRecentApartments] = useState(() => loadRecentApartments());

  const [buildings, setBuildings] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [tags, setTags] = useState([]);
  const [storageMode, setStorageMode] = useState('server');
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [unreadChangesCount, setUnreadChangesCount] = useState(0);

  const [activeBuildingId, setActiveBuildingId] = useState(initial.bId);
  const [activeAptNum, setActiveAptNum] = useState(initial.kv);

  const [buildingData, setBuildingData] = useState(null);
  const [loadingBuilding, setLoadingBuilding] = useState(true);

  const [apartmentDetail, setApartmentDetail] = useState(null);
  const [loadingApartment, setLoadingApartment] = useState(false);

  const [lightboxPhoto, setLightboxPhoto] = useState(null);
  const [annotatorPhoto, setAnnotatorPhoto] = useState(null);
  const [printReport, setPrintReport] = useState(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showQr, setShowQr] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showAccessLinks, setShowAccessLinks] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [error, setError] = useState(null);

  // Sync Dark Mode (#4) & Glove Mode (#3) classes to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', Boolean(settings.darkMode));
    root.classList.toggle('glove-mode', Boolean(settings.gloveMode));
  }, [settings.darkMode, settings.gloveMode]);

  useEffect(() => {
    const onHashChange = () => {
      const latestSettings = loadSettings();
      setSettings(latestSettings);
      setAccessState(resolveAccessState(latestSettings));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const refreshUnreadChanges = useCallback(async () => {
    if (!permissions.isOwner) {
      setUnreadChangesCount(0);
      return;
    }
    try {
      const data = await fetchChangelog({ limit: 200 });
      const items = data.items || [];
      const seenTs = settings.lastSeenChangeTs || '';
      const unread = seenTs ? items.filter((i) => i.timestamp > seenTs).length : items.length;
      setUnreadChangesCount(unread);
    } catch {
      // ignore if owner key mismatch
    }
  }, [permissions.isOwner, settings.lastSeenChangeTs]);

  const refreshQueueCount = useCallback(async () => {
    try {
      const cnt = await getOfflineQueueCount();
      setOfflineQueueCount(cnt);
    } catch {
      // ignore
    }
  }, []);

  const handleSyncOfflineQueue = useCallback(async () => {
    try {
      const res = await syncOfflineQueue();
      setOfflineQueueCount(res.remaining);
      if (res.synced > 0) {
        addActivityLog('Автосинхронизация офлайн-очереди', `Отправлено: ${res.synced}`);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshQueueCount();
    const onOnline = () => {
      handleSyncOfflineQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [refreshQueueCount, handleSyncOfflineQueue]);

  const loadOverview = useCallback(async () => {
    try {
      const data = await fetchOverview();
      setBuildings(data.buildings || []);
      setStatuses(data.statuses || []);
      setTags(data.tags || []);
      if (data.storageMode) setStorageMode(data.storageMode);
      if (data.buildings?.length) recordFlagSnapshot(data.buildings);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadBuilding = useCallback(async (bId) => {
    setLoadingBuilding(true);
    try {
      const data = await fetchBuildingApartments(bId);
      setBuildingData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingBuilding(false);
    }
  }, []);

  const loadApartment = useCallback(async (bId, aptNum) => {
    if (aptNum === null || aptNum === undefined) {
      setApartmentDetail(null);
      return;
    }
    setLoadingApartment(true);
    try {
      const data = await fetchApartmentDetail(bId, aptNum);
      setApartmentDetail(data);
      const updatedRecent = pushRecentApartment(bId, data.building.name, aptNum);
      setRecentApartments(updatedRecent);
    } catch (err) {
      setError(err.message);
      setActiveAptNum(null);
      writeHash(bId, null);
    } finally {
      setLoadingApartment(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    refreshUnreadChanges();
  }, [refreshUnreadChanges]);

  useEffect(() => {
    loadBuilding(activeBuildingId);
  }, [activeBuildingId, loadBuilding]);

  useEffect(() => {
    loadApartment(activeBuildingId, activeAptNum);
  }, [activeBuildingId, activeAptNum, loadApartment]);

  const handleSaveSettings = (next) => {
    saveSettings(next);
    setSettings(next);
  };

  const handleToggleDarkMode = () => {
    handleSaveSettings({ ...settings, darkMode: !settings.darkMode });
  };

  const handleUnlockReadOnly = () => {
    if (permissions.isContractor || permissions.isViewer) return;
    if (settings.pinCode) {
      const entered = window.prompt('Введите PIN-код для включения редактирования:');
      if (entered === null) return;
      if (entered !== settings.pinCode) {
        alert('Неверный PIN-код');
        return;
      }
    }
    handleSaveSettings({ ...settings, readOnlyMode: false });
  };

  const handleSelectBuilding = (bId) => {
    setActiveBuildingId(bId);
    setActiveAptNum(null);
    setApartmentDetail(null);
    writeHash(bId, null);
  };

  const handleOpenApartment = (aptNum) => {
    setActiveAptNum(aptNum);
    writeHash(activeBuildingId, aptNum);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToApartment = (bId, aptNum) => {
    setActiveBuildingId(bId);
    setActiveAptNum(aptNum);
    writeHash(bId, aptNum);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToGrid = () => {
    setActiveAptNum(null);
    setApartmentDetail(null);
    writeHash(activeBuildingId, null);
    loadBuilding(activeBuildingId);
    loadOverview();
  };

  const handleRefreshAll = async () => {
    await Promise.all([
      loadOverview(),
      loadBuilding(activeBuildingId),
      activeAptNum !== null ? loadApartment(activeBuildingId, activeAptNum) : Promise.resolve(),
      refreshQueueCount(),
      refreshUnreadChanges(),
    ]);
  };

  // Voice navigation command router (#2)
  const handleVoiceCommand = async (rawText) => {
    const cmd = rawText.toLowerCase();
    const numMatch = cmd.match(/(\d{1,3})/);
    if ((cmd.includes('откр') || cmd.includes('квартир')) && numMatch) {
      const num = Number(numMatch[1]);
      const bId = resolveBuildingByApt(num);
      if (bId) handleJumpToApartment(bId, num);
      return;
    }
    if (cmd.includes('следующ') && apartmentDetail) {
      if (apartmentDetail.apartmentNumber < apartmentDetail.building.to) {
        handleOpenApartment(apartmentDetail.apartmentNumber + 1);
      }
      return;
    }
    if (cmd.includes('предыдущ') && apartmentDetail) {
      if (apartmentDetail.apartmentNumber > apartmentDetail.building.from) {
        handleOpenApartment(apartmentDetail.apartmentNumber - 1);
      }
      return;
    }
    if (cmd.includes('назад') || cmd.includes('все квартиры')) {
      handleBackToGrid();
      return;
    }
    if (cmd.includes('тёмн') || cmd.includes('темн') || cmd.includes('светл')) {
      handleToggleDarkMode();
      return;
    }
    if (cmd.includes('аналитик')) {
      if (!permissions.isContractor) setShowAnalytics(true);
      return;
    }
    if (cmd.includes('поиск')) {
      setShowSearch(true);
      return;
    }
    if (cmd.includes('сводк') || cmd.includes('дефект')) {
      if (apartmentDetail && cmd.includes('двер') && permissions.canEditMeta) {
        const next = Array.from(new Set([...(apartmentDetail.flags || []), 'door_defect']));
        await updateApartment(apartmentDetail.building.id, apartmentDetail.apartmentNumber, {
          flags: next,
        });
        await handleRefreshAll();
      } else {
        setShowIssues(true);
      }
      return;
    }
    if (apartmentDetail && permissions.canEditMeta) {
      let flag = null;
      if (cmd.includes('ключ')) flag = 'no_key';
      else if (cmd.includes('окн')) flag = 'no_window';
      else if (cmd.includes('склад')) flag = 'foreign_storage';
      else if (cmd.includes('двер')) flag = 'door_defect';
      if (flag) {
        const next = Array.from(new Set([...(apartmentDetail.flags || []), flag]));
        await updateApartment(apartmentDetail.building.id, apartmentDetail.apartmentNumber, {
          flags: next,
        });
        await handleRefreshAll();
      }
    }
  };

  const handleOpenBuildingPrintReport = async (opts = { onlyWithPhotos: true }) => {
    try {
      const data = await fetchBuildingReportData(activeBuildingId, opts);
      setPrintReport({
        title: `Фотоотчёт — ${data.building.name}`,
        subtitle: `Квартиры ${data.building.from}–${data.building.to}`,
        buildingName: data.building.name,
        apartments: data.apartments,
      });
    } catch (err) {
      alert(err.message);
    }
  };

  const handleOpenApartmentPrintReport = () => {
    if (!apartmentDetail) return;
    setPrintReport({
      title: `Фотоотчёт — ${apartmentDetail.building.name}, Квартира №${apartmentDetail.apartmentNumber}`,
      subtitle: `Папка ${apartmentDetail.folderName}`,
      buildingName: apartmentDetail.building.name,
      apartments: [apartmentDetail],
    });
  };

  const activeBuilding =
    buildings.find((b) => b.id === activeBuildingId) || buildingData?.building || null;
  const effectiveTags =
    settings.customTags && settings.customTags.length > 0 ? settings.customTags : tags;

  const totalPhotosAll = buildings.reduce((acc, b) => acc + (b.stats?.totalPhotos || 0), 0);
  const hoursSinceBackup = settings.lastBackupAt
    ? (Date.now() - new Date(settings.lastBackupAt).getTime()) / 3600000
    : 999;
  const showBackupReminder =
    totalPhotosAll > 0 &&
    (settings.backupReminderHours || 0) > 0 &&
    hoursSinceBackup >= settings.backupReminderHours;

  const effectiveSettings = accessState?.customerDemo
    ? { ...settings, customerDemoMode: true }
    : settings;

  const isOverlayPrintActive = Boolean(printReport || showQr);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className={isOverlayPrintActive ? 'no-print' : ''}>
        <BuildingOverview
          buildings={buildings}
          activeBuildingId={activeBuildingId}
          storageMode={storageMode}
          settings={effectiveSettings}
          permissions={permissions}
          unreadChangesCount={unreadChangesCount}
          recentApartments={recentApartments}
          offlineQueueCount={offlineQueueCount}
          showBackupReminder={showBackupReminder}
          onSyncOfflineQueue={async () => {
            await handleSyncOfflineQueue();
            await handleRefreshAll();
          }}
          onToggleDarkMode={handleToggleDarkMode}
          onVoiceCommand={handleVoiceCommand}
          onSelectBuilding={handleSelectBuilding}
          onJumpToApartment={handleJumpToApartment}
          onOpenSearch={() => setShowSearch(true)}
          onOpenIssues={() => setShowIssues(true)}
          onOpenAnalytics={() => {
            if (!permissions.isContractor) setShowAnalytics(true);
          }}
          onOpenChangelog={() => {
            if (permissions.isOwner) setShowChangelog(true);
          }}
          onOpenAccessLinks={() => {
            if (permissions.isOwner) setShowAccessLinks(true);
          }}
          onOpenQr={() => setShowQr({ initialApt: activeAptNum })}
          onOpenSettings={() => {
            if (permissions.canOpenSettings) setShowSettings(true);
          }}
          onUnlockReadOnly={handleUnlockReadOnly}
        />

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {error && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="font-medium underline"
              >
                Скрыть
              </button>
            </div>
          )}

          {activeAptNum !== null ? (
            loadingApartment && !apartmentDetail ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                Открытие папки квартиры №{activeAptNum}...
              </div>
            ) : apartmentDetail ? (
              <ApartmentDetail
                apartment={apartmentDetail}
                building={apartmentDetail.building}
                statuses={statuses}
                tags={effectiveTags}
                settings={effectiveSettings}
                permissions={permissions}
                onBack={handleBackToGrid}
                onNavigateApartment={handleOpenApartment}
                onRefresh={handleRefreshAll}
                onOpenLightbox={(photo) => setLightboxPhoto(photo)}
                onOpenAnnotator={(photo) => setAnnotatorPhoto(photo)}
                onOpenApartmentPrintReport={handleOpenApartmentPrintReport}
                onOpenQrForApt={() => setShowQr({ initialApt: apartmentDetail.apartmentNumber })}
              />
            ) : null
          ) : (
            <ApartmentGrid
              building={activeBuilding}
              apartments={buildingData?.apartments || []}
              stats={buildingData?.stats}
              loading={loadingBuilding}
              settings={effectiveSettings}
              permissions={permissions}
              initialFlagFilter={accessState?.contractorFilter?.flag || ''}
              onOpenApartment={handleOpenApartment}
              onOpenBuildingPrintReport={handleOpenBuildingPrintReport}
              onRefresh={handleRefreshAll}
            />
          )}
        </main>
      </div>

      {lightboxPhoto && apartmentDetail && (
        <LightboxModal
          photos={apartmentDetail.photos || []}
          currentPhoto={
            (apartmentDetail.photos || []).find((p) => p.id === lightboxPhoto.id) || lightboxPhoto
          }
          buildingId={apartmentDetail.building.id}
          aptNumber={apartmentDetail.apartmentNumber}
          tags={effectiveTags}
          readOnly={!permissions.canEditMeta}
          onClose={() => setLightboxPhoto(null)}
          onSelectPhoto={(photo) => setLightboxPhoto(photo)}
          onOpenAnnotator={(photo) => setAnnotatorPhoto(photo)}
          onRefresh={handleRefreshAll}
        />
      )}

      {annotatorPhoto && apartmentDetail && (
        <PhotoAnnotatorModal
          photo={annotatorPhoto}
          onClose={() => setAnnotatorPhoto(null)}
          onSaveFile={async (file) => {
            await replacePhotoImage(
              apartmentDetail.building.id,
              apartmentDetail.apartmentNumber,
              annotatorPhoto.id,
              file
            );
            addActivityLog(
              'Разметка дефекта на фото',
              `${apartmentDetail.building.name}, Кв. №${apartmentDetail.apartmentNumber}`
            );
            await handleRefreshAll();
          }}
        />
      )}

      {printReport && (
        <PrintReportModal
          title={printReport.title}
          subtitle={printReport.subtitle}
          projectTitle={effectiveSettings.projectTitle}
          settings={effectiveSettings}
          defaultCols={effectiveSettings.pdfCols}
          buildingName={printReport.buildingName}
          apartments={printReport.apartments}
          onClose={() => setPrintReport(null)}
        />
      )}

      {showSearch && (
        <GlobalSearchModal
          onClose={() => setShowSearch(false)}
          onJumpToApartment={handleJumpToApartment}
        />
      )}

      {showIssues && (
        <IssuesFeedModal
          onClose={() => setShowIssues(false)}
          onJumpToApartment={handleJumpToApartment}
        />
      )}

      {showAnalytics && (
        <AnalyticsModal
          activeBuildingId={activeBuildingId}
          settings={effectiveSettings}
          onClose={() => setShowAnalytics(false)}
        />
      )}

      {showQr && activeBuilding && (
        <QrCodeModal
          building={activeBuilding}
          initialApt={showQr.initialApt}
          onClose={() => setShowQr(null)}
        />
      )}

      {showSettings && permissions.canOpenSettings && (
        <SettingsBackupModal
          settings={settings}
          onSaveSettings={handleSaveSettings}
          onRefreshAll={handleRefreshAll}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showAccessLinks && permissions.isOwner && (
        <AccessLinksModal
          settings={settings}
          onSaveSettings={handleSaveSettings}
          storageMode={storageMode}
          onClose={() => setShowAccessLinks(false)}
        />
      )}

      {showChangelog && permissions.isOwner && (
        <ChangeTrackerModal
          lastSeenChangeTs={settings.lastSeenChangeTs}
          onMarkSeen={(latestTs) => {
            if (latestTs && latestTs !== settings.lastSeenChangeTs) {
              handleSaveSettings({ ...settings, lastSeenChangeTs: latestTs });
            }
            setUnreadChangesCount(0);
          }}
          onNavigateApartment={handleJumpToApartment}
          onDataUpdated={handleRefreshAll}
          onClose={() => setShowChangelog(false)}
        />
      )}
    </div>
  );
}
