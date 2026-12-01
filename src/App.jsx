import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchOverview,
  fetchBuildingApartments,
  fetchApartmentDetail,
  fetchBuildingReportData,
} from './api.js';
import BuildingOverview from './components/BuildingOverview.jsx';
import ApartmentGrid from './components/ApartmentGrid.jsx';
import ApartmentDetail from './components/ApartmentDetail.jsx';
import LightboxModal from './components/LightboxModal.jsx';
import PrintReportModal from './components/PrintReportModal.jsx';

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
  const [printReport, setPrintReport] = useState(null);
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

  const handleOpenBuildingPrintReport = async () => {
    try {
      const data = await fetchBuildingReportData(activeBuildingId, true);
      setPrintReport({
        title: `Фотоотчёт — ${data.building.name}`,
        subtitle: `Квартиры ${data.building.from}–${data.building.to} (папки с фото)`,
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

  return (
    <div className="min-h-screen bg-slate-50">
      <div className={printReport ? 'no-print' : ''}>
        <BuildingOverview
          buildings={buildings}
          activeBuildingId={activeBuildingId}
          storageMode={storageMode}
          onSelectBuilding={handleSelectBuilding}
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
                tags={tags}
                onBack={handleBackToGrid}
                onNavigateApartment={handleOpenApartment}
                onRefresh={handleRefreshAll}
                onOpenLightbox={(photo) => setLightboxPhoto(photo)}
                onOpenApartmentPrintReport={handleOpenApartmentPrintReport}
              />
            ) : null
          ) : (
            <ApartmentGrid
              building={activeBuilding}
              apartments={buildingData?.apartments || []}
              stats={buildingData?.stats}
              loading={loadingBuilding}
              onOpenApartment={handleOpenApartment}
              onOpenBuildingPrintReport={handleOpenBuildingPrintReport}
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
          tags={tags}
          onClose={() => setLightboxPhoto(null)}
          onSelectPhoto={(photo) => setLightboxPhoto(photo)}
          onRefresh={handleRefreshAll}
        />
      )}

      {printReport && (
        <PrintReportModal
          title={printReport.title}
          subtitle={printReport.subtitle}
          buildingName={printReport.buildingName}
          apartments={printReport.apartments}
          onClose={() => setPrintReport(null)}
        />
      )}
    </div>
  );
}
