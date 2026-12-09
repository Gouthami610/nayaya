import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  ExternalLink,
  LocateFixed,
  Lock,
  MapPin,
  PhoneCall,
  ShieldAlert,
} from 'lucide-react';

export interface EmergencyResourceItem {
  resourceId: string;
  name: string;
  category: string;
  state: string;
  district: string;
  helpline: string;
  website: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  availability: string;
  verifiedSource: string;
}

interface LegalAidMapProps {
  resources: EmergencyResourceItem[];
  quotaExceeded: boolean;
  onConsentLocationChange?: (consented: boolean) => void;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const ResourceMarker: React.FC<{
  resource: EmergencyResourceItem;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
}> = ({ resource, isSelected, onSelect, onClose }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  if (resource.latitude === null || resource.longitude === null) return null;

  const isCrisis = resource.category.toLowerCase().includes('crisis') || resource.category.toLowerCase().includes('one stop');

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: resource.latitude, lng: resource.longitude }}
        onClick={onSelect}
        title={resource.name}
      >
        <Pin
          background={isCrisis ? '#991b1b' : '#172554'}
          borderColor="#ffffff"
          glyphColor="#ffffff"
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="max-w-xs p-1 space-y-1.5 text-zinc-900">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-900">
              {resource.category}
            </p>
            <p className="text-sm font-bold leading-snug">{resource.name}</p>
            <p className="text-xs text-zinc-600">{resource.address}</p>
            <p className="text-xs font-mono text-zinc-800">Helpline: {resource.helpline}</p>
            <p className="text-[11px] text-zinc-500">{resource.availability}</p>
            <div className="pt-1 flex items-center gap-3 text-xs">
              <a
                href={resource.website}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-900 font-semibold hover:underline inline-flex items-center gap-1"
              >
                Portal <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${resource.name} ${resource.address}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-700 hover:underline inline-flex items-center gap-1"
              >
                Google Maps <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const LegalAidMap: React.FC<LegalAidMapProps> = ({
  resources,
  quotaExceeded,
  onConsentLocationChange,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
  const [consentLocation, setConsentLocation] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>('all');

  useEffect(() => {
    onConsentLocationChange?.(consentLocation);
  }, [consentLocation, onConsentLocationChange]);

  const handleToggleConsent = (checked: boolean) => {
    setConsentLocation(checked);
    setGeoError(null);
    if (!checked) {
      setUserCoords(null);
      return;
    }
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable in this device or preview frame.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        setGeoError('Location permission was declined. Map continues showing centres without your GPS.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const mapResources = useMemo(() => {
    return resources
      .filter((r) => r.latitude !== null && r.longitude !== null)
      .filter((r) => filterCategory === 'all' || r.category.toLowerCase().includes(filterCategory))
      .map((r) => ({
        ...r,
        distanceKm:
          userCoords && r.latitude !== null && r.longitude !== null
            ? haversineKm(userCoords.lat, userCoords.lng, r.latitude, r.longitude)
            : null,
      }))
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        return a.state.localeCompare(b.state);
      });
  }, [resources, filterCategory, userCoords]);

  const selectedResource = useMemo(
    () => mapResources.find((r) => r.resourceId === selectedResourceId) || null,
    [mapResources, selectedResourceId]
  );

  const defaultCenter = userCoords
    ? userCoords
    : selectedResource && selectedResource.latitude && selectedResource.longitude
    ? { lat: selectedResource.latitude, lng: selectedResource.longitude }
    : { lat: 15.3173, lng: 75.7139 }; // Focus Karnataka / South & Central India overview initially

  const defaultZoom = userCoords ? 11 : selectedResource ? 12 : 5;

  return (
    <div className="bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div className="space-y-1">
          <h3 className="font-serif text-xl font-bold text-zinc-950 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-blue-950" />
            Verified Legal Aid &amp; Women Support Centres Map
          </h3>
          <p className="text-xs text-zinc-600 max-w-2xl">
            Locate official NALSA / DLSA Legal Aid offices and Sakhi One Stop Centres. Your live location is{' '}
            <strong>never shared</strong> with providers or other citizens by default.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            aria-label="Filter support centres on map"
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium text-zinc-900"
          >
            <option value="all">All Verified Centres</option>
            <option value="legal aid">DLSA / SLSA Legal Aid Offices</option>
            <option value="one stop">Sakhi / Bharosa One Stop Centres</option>
            <option value="crisis">24x7 Helplines</option>
          </select>
        </div>
      </div>

      {/* Explicit Consent Location Privacy Control */}
      <div className="p-4 rounded-lg bg-[#FAF8F5] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label className="flex items-start gap-2.5 text-xs text-zinc-800 cursor-pointer">
          <input
            type="checkbox"
            checked={consentLocation}
            onChange={(e) => handleToggleConsent(e.target.checked)}
            className="w-4 h-4 mt-0.5 rounded border-stone-300 shrink-0"
          />
          <span>
            <strong className="inline-flex items-center gap-1 text-zinc-950">
              <LocateFixed className="w-3.5 h-3.5 text-blue-950" />
              Optional: Use my approximate location locally to sort nearest Legal Aid Centres
            </strong>
            <span className="block text-zinc-600 mt-0.5">
              Calculated strictly inside your browser to measure distance to public offices. Coordinates are never sent to legal providers.
            </span>
          </span>
        </label>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-900 shrink-0">
          <Lock className="w-3.5 h-3.5" />
          {userCoords ? 'Local Distance Sort Active' : 'GPS Off (Private)'}
        </span>
      </div>

      {geoError && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {geoError}
        </p>
      )}

      {/* Interactive Map Canvas + Directory Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          {apiKey && !quotaExceeded ? (
            <div className="w-full h-[400px] rounded-xl overflow-hidden border border-stone-300 bg-stone-100">
              <APIProvider apiKey={apiKey} language="en" region="IN">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  defaultCenter={defaultCenter}
                  defaultZoom={defaultZoom}
                  center={
                    selectedResource && selectedResource.latitude && selectedResource.longitude
                      ? { lat: selectedResource.latitude, lng: selectedResource.longitude }
                      : undefined
                  }
                  zoom={selectedResource ? 13 : undefined}
                  gestureHandling="cooperative"
                  className="w-full h-full"
                >
                  {userCoords && (
                    <AdvancedMarker position={userCoords} title="Your approximate browser location (Private)">
                      <Pin background="#047857" borderColor="#ffffff" glyphColor="#ffffff" />
                    </AdvancedMarker>
                  )}
                  {mapResources.map((r) => (
                    <ResourceMarker
                      key={r.resourceId}
                      resource={r}
                      isSelected={selectedResourceId === r.resourceId}
                      onSelect={() => setSelectedResourceId(r.resourceId)}
                      onClose={() => setSelectedResourceId(null)}
                    />
                  ))}
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            <div className="w-full h-[400px] rounded-xl border border-stone-300 bg-[#FAF8F5] p-6 flex flex-col justify-center items-center text-center space-y-3">
              <MapPin className="w-10 h-10 text-blue-950" />
              <p className="font-serif text-lg font-semibold text-zinc-900">
                Interactive Map Preview Unavailable — Verified Centres Listed Alongside
              </p>
              <p className="text-xs text-zinc-600 max-w-md leading-relaxed">
                {quotaExceeded
                  ? 'Google Maps demo quota was reached. You can still inspect every verified DLSA & Sakhi centre address, call helplines directly, or open directions in Google Maps.'
                  : 'Google Maps API key is not active in this client preview. Use the verified directory cards and direct Google Maps links beside this panel.'}
              </p>
              <a
                href="https://www.google.com/maps/search/?api=1&query=District+Legal+Services+Authority+Sakhi+One+Stop+Centre+India"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-950 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                Open Legal Aid Centres in Google Maps <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Scrollable Official Centres List */}
        <div className="lg:col-span-5 max-h-[400px] overflow-y-auto space-y-2.5 pr-1">
          {mapResources.map((r) => {
            const active = selectedResourceId === r.resourceId;
            return (
              <div
                key={r.resourceId}
                className={`p-3.5 rounded-lg border transition-colors ${
                  active ? 'border-blue-950 bg-blue-50/40' : 'border-stone-200 bg-white hover:border-stone-400'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedResourceId(r.resourceId)}
                    className="text-left cursor-pointer flex-1"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-950">
                      {r.category} · {r.district}, {r.state}
                    </p>
                    <p className="text-sm font-semibold text-zinc-950 mt-0.5">{r.name}</p>
                  </button>
                  {r.distanceKm !== null && (
                    <span className="font-mono text-[11px] font-semibold text-emerald-900 shrink-0 tabular-nums">
                      ~{r.distanceKm.toFixed(1)} km
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-600 mt-1 leading-snug">{r.address}</p>
                <div className="mt-2 pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-zinc-900">Tel: {r.helpline}</span>
                  <div className="flex items-center gap-3">
                    <a
                      href={r.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-900 font-medium hover:underline inline-flex items-center gap-1"
                    >
                      Portal <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name} ${r.address}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-zinc-700 hover:underline inline-flex items-center gap-1"
                    >
                      Directions <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Verified Helplines & Safety Non-Dispatch Notice */}
      <div className="pt-3 border-t border-stone-200 space-y-3">
        <div className="flex items-start gap-2.5 text-xs text-red-950 bg-red-50/70 border border-red-200 rounded-lg p-3.5">
          <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Safety Disclaimer:</strong> NyayaSahaya coordinates legal information and scheduled consultations, and{' '}
            <strong>does not operate automated police or emergency dispatch</strong>. In immediate danger, dial verified national numbers directly:
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          {[
            { num: '112', label: 'Emergency / Police' },
            { num: '181', label: 'Women Helpline 24x7' },
            { num: '15100', label: 'NALSA Free Legal Aid' },
            { num: '7827170170', label: 'NCW 24x7 Helpline' },
            { num: '1930', label: 'Cyber Crime Helpline' },
          ].map((h) => (
            <a
              key={h.num}
              href={`tel:${h.num}`}
              className="p-3 rounded-lg border border-stone-200 bg-[#FAF8F5] hover:border-blue-900/40 flex items-center justify-between gap-2"
            >
              <div>
                <p className="font-mono text-base font-bold text-blue-950 tabular-nums">{h.num}</p>
                <p className="text-[11px] text-zinc-600">{h.label}</p>
              </div>
              <PhoneCall className="w-4 h-4 text-blue-900 shrink-0" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
};
