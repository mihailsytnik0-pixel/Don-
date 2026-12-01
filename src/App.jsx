import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchOverview,
  fetchBuildingApartments,
  fetchApartmentDetail,
  fetchBuildingReportData,
  replacePhotoImage,
} from './api.js';
import {
  addActivityLog,
  loadRecentApartments,
  loadSettings,
  pushRecentApartment,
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
import QrCodeModal from './components/QrCodeModal.jsx';
import SettingsBackupModal from './components/SettingsBackupModal.jsx';

function parseHash() {
  const hash = window.location.hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  const bId = Number(params.get('korpus')) || 1;
  const kv = params.get('kv') ? Number(params.get('kv')) : null;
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

export default function App() {
  const initial = parseHash();
  const [settings, setSettings] = useState(() => loadSettings());
  const [recentApartments, setRecentApartments] = useState(() => loadRecentApartments());

  const [buildings, setBuildings] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [tags, setTags] = useState([]);
  const [storageMode, setStorageMode] = useState('server');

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
  const [showQr, setShowQr] = useState(null); // { initialApt }
  const [showSettings, setShowSettings] = useState(false);
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await fetchOverview();
      setBuildings(data.buildings || []);
      setStatuses(data.statuses || []);
      setTags(data.tags || []);
      if (data.storageMode) setStorageMode(data.storageMode);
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
    loadBuilding(activeBuildingId);
  }, [activeBuildingId, loadBuilding]);

  useEffect(() => {
    loadApartment(activeBuildingId, activeAptNum);
  }, [activeBuildingId, activeAptNum, loadApartment]);

  const handleSaveSettings = (next) => {
    saveSettings(next);
    setSettings(next);
  };

  const handleUnlockReadOnly = () => {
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
    ]);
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

  const isOverlayPrintActive = Boolean(printReport || showQr);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className={isOverlayPrintActive ? 'no-print' : ''}>
        <BuildingOverview
          buildings={buildings}
          activeBuildingId={activeBuildingId}
          storageMode={storageMode}
          settings={settings}
          recentApartments={recentApartments}
          onSelectBuilding={handleSelectBuilding}
          onJumpToApartment={handleJumpToApartment}
          onOpenSearch={() => setShowSearch(true)}
          onOpenIssues={() => setShowIssues(true)}
          onOpenQr={() => setShowQr({ initialApt: activeAptNum })}
          onOpenSettings={() => setShowSettings(true)}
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
                settings={settings}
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
              settings={settings}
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
          readOnly={Boolean(settings.readOnlyMode)}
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
          projectTitle={settings.projectTitle}
          defaultCols={settings.pdfCols}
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

      {showQr && activeBuilding && (
        <QrCodeModal
          building={activeBuilding}
          initialApt={showQr.initialApt}
          onClose={() => setShowQr(null)}
        />
      )}

      {showSettings && (
        <SettingsBackupModal
          settings={settings}
          onSaveSettings={handleSaveSettings}
          onRefreshAll={handleRefreshAll}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
