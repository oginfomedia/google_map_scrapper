import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowRight,
  MapPin,
  Briefcase,
  SlidersHorizontal,
  Building2,
  Globe,
  Phone,
  Star,
  ExternalLink,
  ChevronDown,
  XCircle,
} from 'lucide-react';
import {
  cancelSearchJob,
  createSearchJob,
  getSearchJob,
  getSearchOptions,
} from '../api/searchJobsApi';
import { listBusinesses } from '../api/businessesApi';
import { extractApiError } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { EmptyState } from '../components/UiStates';

const CRITERIA_OPTIONS = [
  { value: 'NO_WEBSITE', label: 'Businesses without websites' },
  { value: 'INACCESSIBLE_WEBSITE', label: 'Businesses with inaccessible websites' },
  { value: 'WEBSITE_ERRORS', label: 'Businesses with website errors' },
  { value: 'MISSING_FEATURES', label: 'Businesses missing important website features' },
];

const FALLBACK_CITIES = ['Pune', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Delhi'];

const FALLBACK_AREAS_BY_CITY = {
  Pune: [
    'Baner',
    'Wakad',
    'Balewadi',
    'Aundh',
    'Kothrud',
    'Bavdhan',
    'Kharadi',
    'Hadapsar',
    'Hinjewadi',
    'Shivajinagar',
    'Viman Nagar',
    'Pimple Saudagar',
    'Pimpri',
    'Chinchwad',
    'Pashan',
    'Karve Nagar',
    'Warje',
    'Kondhwa',
    'Camp',
    'Swargate',
    'Katraj',
    'Bibwewadi',
  ],
};

const FALLBACK_CATEGORIES = [
  { key: 'restaurants_cafes', label: 'Restaurants and cafes' },
  { key: 'hospitals_clinics', label: 'Hospitals and clinics' },
  { key: 'schools_colleges', label: 'Schools and colleges' },
  { key: 'coaching_tuition', label: 'Coaching classes and tuition classes' },
  { key: 'gyms_fitness', label: 'Gyms and fitness centers' },
  { key: 'salons_beauty', label: 'Salons and beauty parlours' },
  { key: 'hotels_accommodation', label: 'Hotels and accommodation' },
  { key: 'it_software', label: 'IT companies and software services' },
  { key: 'real_estate', label: 'Real estate agencies' },
  { key: 'digital_marketing', label: 'Digital marketing agencies' },
  { key: 'automobile_services', label: 'Automobile services' },
  { key: 'shopping_retail', label: 'Shopping malls and retail stores' },
  { key: 'supermarkets', label: 'Supermarkets' },
  { key: 'furniture_shops', label: 'Furniture shops' },
  { key: 'medical_stores', label: 'Medical stores' },
  { key: 'banks_finance', label: 'Banks and financial services' },
  { key: 'travel_agencies', label: 'Travel agencies' },
  { key: 'construction', label: 'Construction businesses' },
  { key: 'event_management', label: 'Event management businesses' },
  { key: 'photography_studios', label: 'Photography studios' },
  { key: 'repair_maintenance', label: 'Repair and maintenance services' },
  { key: 'professional_services', label: 'Professional services' },
];

const ACTIVE_STATUSES = new Set(['PENDING', 'DISCOVERING', 'PROCESSING']);
const CUSTOM_CITY_OPTION = '__CUSTOM_CITY__';
const CUSTOM_AREA_OPTION = '__CUSTOM_AREA__';
const CUSTOM_CATEGORY_OPTION = '__CUSTOM_CATEGORY__';

export default function FindLeadsPage() {
  const [options, setOptions] = useState({
    allBusinessTypesKey: 'ALL_BUSINESS_TYPES',
    allAreasKey: 'ALL_AREAS',
    cities: FALLBACK_CITIES,
    areasByCity: FALLBACK_AREAS_BY_CITY,
    categories: FALLBACK_CATEGORIES,
  });

  const [selectedCity, setSelectedCity] = useState('');
  const [customCity, setCustomCity] = useState('');

  const [selectedArea, setSelectedArea] = useState('');
  const [customArea, setCustomArea] = useState('');
  const [areaSearch, setAreaSearch] = useState('');
  const [areaDropdownOpen, setAreaDropdownOpen] = useState(false);
  const areaDropdownRef = useRef(null);

  const [selectedCategory, setSelectedCategory] = useState('');
  const [customKeyword, setCustomKeyword] = useState('');

  const [maxBusinesses, setMaxBusinesses] = useState(20);
  const [targetCriteria, setTargetCriteria] = useState([
    'NO_WEBSITE',
    'INACCESSIBLE_WEBSITE',
    'WEBSITE_ERRORS',
    'MISSING_FEATURES',
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const [activeJob, setActiveJob] = useState(null);
  const [discoveredBusinesses, setDiscoveredBusinesses] = useState([]);
  const [businessesLoading, setBusinessesLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    getSearchOptions()
      .then((data) => {
        if (mounted && data) {
          setOptions((prev) => ({ ...prev, ...data }));
        }
      })
      .catch(() => {
        // Fallback options already initialized
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (areaDropdownRef.current && !areaDropdownRef.current.contains(event.target)) {
        setAreaDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const effectiveCity = useMemo(() => {
    if (selectedCity === CUSTOM_CITY_OPTION) {
      return customCity.trim();
    }
    return selectedCity;
  }, [selectedCity, customCity]);

  const availableAreas = useMemo(() => {
    if (!effectiveCity) return [];
    const matchedKey = Object.keys(options.areasByCity || {}).find(
      (k) => k.toLowerCase() === effectiveCity.toLowerCase()
    );
    return matchedKey ? options.areasByCity[matchedKey] : [];
  }, [effectiveCity, options.areasByCity]);

  const filteredAreas = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    if (!q) return availableAreas;
    return availableAreas.filter((areaName) => areaName.toLowerCase().includes(q));
  }, [availableAreas, areaSearch]);

  async function refreshJobBusinesses(jobId) {
    if (!jobId) return;
    setBusinessesLoading(true);
    try {
      const data = await listBusinesses({ searchJobId: jobId, limit: 100 });
      setDiscoveredBusinesses(data.items || []);
    } catch {
      // Keep existing list on transient polling errors
    } finally {
      setBusinessesLoading(false);
    }
  }

  useEffect(() => {
    if (!activeJob?.id) return undefined;
    refreshJobBusinesses(activeJob.id);

    if (!ACTIVE_STATUSES.has(activeJob.status)) {
      return undefined;
    }

    const interval = setInterval(async () => {
      try {
        const latest = await getSearchJob(activeJob.id);
        setActiveJob(latest);
        await refreshJobBusinesses(activeJob.id);
      } catch (err) {
        setError(extractApiError(err, 'Failed to refresh search job status'));
      }
    }, 2500);

    return () => clearInterval(interval);
  }, [activeJob?.id, activeJob?.status]);

  const hasValidCity = useMemo(() => {
    if (selectedCity === CUSTOM_CITY_OPTION) {
      return customCity.trim().length >= 2;
    }
    return Boolean(selectedCity);
  }, [selectedCity, customCity]);

  function handleCityChange(nextCity) {
    setSelectedCity(nextCity);
    if (nextCity !== CUSTOM_CITY_OPTION) {
      setCustomCity('');
    }
    setSelectedArea('');
    setCustomArea('');
    setAreaSearch('');
    setAreaDropdownOpen(false);
  }

  function handleReset() {
    setSelectedCity('');
    setCustomCity('');
    setSelectedArea('');
    setCustomArea('');
    setAreaSearch('');
    setAreaDropdownOpen(false);
    setSelectedCategory('');
    setCustomKeyword('');
    setMaxBusinesses(20);
    setError('');
  }

  function toggleCriterion(value) {
    setTargetCriteria((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!effectiveCity || effectiveCity.length < 2) {
      setError('Please select or enter a valid city/location.');
      return;
    }

    if (selectedCategory === CUSTOM_CATEGORY_OPTION && customKeyword.trim().length < 2) {
      setError('Enter a custom business keyword (at least 2 characters).');
      return;
    }

    if (selectedArea === CUSTOM_AREA_OPTION && customArea.trim().length < 2) {
      setError('Enter a custom area/locality (at least 2 characters) or choose All Areas.');
      return;
    }

    if (!selectedArea) {
      setError('Please select an area/locality.');
      return;
    }

    if (!selectedCategory) {
      setError('Please select a business type.');
      return;
    }

    if (!maxBusinesses || Number(maxBusinesses) < 1 || Number(maxBusinesses) > 100) {
      setError('Please enter a valid Lead Limit between 1 and 100.');
      return;
    }

    if (targetCriteria.length === 0) {
      setError('Select at least one target criterion.');
      return;
    }

    const areaValue =
      selectedArea === CUSTOM_AREA_OPTION ? customArea.trim() : selectedArea;

    const categoryPayload =
      selectedCategory === CUSTOM_CATEGORY_OPTION
        ? customKeyword.trim()
        : selectedCategory;

    const locationLabel =
      areaValue && areaValue !== 'ALL_AREAS'
        ? `${areaValue}, ${effectiveCity}`
        : effectiveCity;

    setSubmitting(true);
    setDiscoveredBusinesses([]);
    try {
      const created = await createSearchJob({
        category: categoryPayload,
        ...(selectedCategory === CUSTOM_CATEGORY_OPTION
          ? { customKeyword: customKeyword.trim() }
          : {}),
        city: effectiveCity,
        area: areaValue,
        location: locationLabel,
        maxBusinesses: Number(maxBusinesses),
        targetCriteria,
      });
      const details = await getSearchJob(created.id);
      setActiveJob(details);
    } catch (err) {
      setError(extractApiError(err, 'Unable to start lead search'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelJob() {
    if (!activeJob?.id) return;
    setCancelling(true);
    setError('');
    try {
      await cancelSearchJob(activeJob.id);
      const latest = await getSearchJob(activeJob.id);
      setActiveJob(latest);
    } catch (err) {
      setError(extractApiError(err, 'Failed to cancel search job'));
    } finally {
      setCancelling(false);
    }
  }

  const processedCount = activeJob?._count?.businesses ?? activeJob?.analyzedCount ?? 0;
  const discoveredCount = activeJob?.discoveredCount ?? 0;
  const failedCount = activeJob?.failedCount ?? 0;
  const progressPct =
    discoveredCount > 0
      ? Math.min(100, Math.round(((processedCount + failedCount) / discoveredCount) * 100))
      : activeJob?.status === 'COMPLETED'
        ? 100
        : 0;

  const discoveryProgress = activeJob?.discoveryProgress;

  const areaButtonLabel =
    !selectedArea
      ? 'Select Area'
      : selectedArea === 'ALL_AREAS'
        ? 'All Areas (City-wide)'
        : selectedArea === CUSTOM_AREA_OPTION
          ? customArea.trim() || 'Custom Locality...'
          : selectedArea;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Find Leads</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Discover businesses by city, area/locality, and business type via Google Maps Places API.
          </p>
        </div>
        <Link to="/search-history" className="saas-btn-secondary">
          View Search History
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Search Form */}
        <div className="lg:col-span-5 saas-card p-6">
          <div className="flex items-center gap-2.5 pb-4 mb-5 border-b border-[#E2E8F0]">
            <div className="h-9 w-9 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <Search className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">Business Discovery Search</h2>
              <p className="text-xs text-[#64748B]">
                Filter by city, locality, business type &amp; lead limit
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-start gap-2.5 text-sm text-[#DC2626]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="font-medium text-[#DC2626]">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} onReset={handleReset} className="space-y-4">
            {/* 1. City */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">City</label>
              <div className="relative">
                <MapPin className="h-4 w-4 text-[#64748B] absolute left-3.5 top-3 pointer-events-none" />
                <select
                  required
                  value={selectedCity}
                  onChange={(e) => handleCityChange(e.target.value)}
                  className={`saas-select pl-10 ${selectedCity ? 'text-[#334155]' : 'text-[#64748B]'}`}
                >
                  <option value="">Select City</option>
                  {(options.cities || FALLBACK_CITIES).map((cityName) => (
                    <option key={cityName} value={cityName}>
                      {cityName}
                    </option>
                  ))}
                  <option value={CUSTOM_CITY_OPTION}>Custom City / Location...</option>
                </select>
              </div>
              {selectedCity === CUSTOM_CITY_OPTION && (
                <input
                  type="text"
                  required
                  minLength={2}
                  value={customCity}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomCity(val);
                    if (val.trim().length < 2) {
                      setSelectedArea('');
                      setCustomArea('');
                      setAreaSearch('');
                      setAreaDropdownOpen(false);
                    }
                  }}
                  placeholder="Enter city or location (e.g. Pune, Nashik)"
                  className="saas-input mt-2"
                />
              )}
            </div>

            {/* 2. Area / Locality (Searchable Dropdown + Custom Locality) */}
            <div ref={areaDropdownRef} className="relative">
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Area / Locality
              </label>

              {hasValidCity && availableAreas.length > 0 ? (
                <>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      disabled={!hasValidCity}
                      tabIndex={-1}
                      aria-hidden="true"
                      value={selectedArea === CUSTOM_AREA_OPTION ? '__CUSTOM__' : selectedArea}
                      onChange={() => {}}
                      className="absolute inset-0 w-full h-full opacity-0 pointer-events-none"
                    />
                    <button
                      type="button"
                      disabled={!hasValidCity}
                      onClick={() => setAreaDropdownOpen((prev) => !prev)}
                      className="saas-input relative flex items-center justify-between text-left disabled:cursor-not-allowed"
                    >
                      <span
                        className={`truncate ${
                          selectedArea ? 'text-[#334155]' : 'text-[#64748B]'
                        }`}
                      >
                        {areaButtonLabel}
                      </span>
                      <ChevronDown className="h-4 w-4 text-[#64748B] shrink-0" />
                    </button>
                  </div>

                  {areaDropdownOpen && (
                    <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white shadow-card-hover p-2 space-y-1.5">
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={areaSearch}
                          onChange={(e) => setAreaSearch(e.target.value)}
                          placeholder={`Search ${effectiveCity} localities...`}
                          className="saas-input pl-8 py-1.5 text-xs"
                          autoFocus
                        />
                      </div>

                      <div className="max-h-52 overflow-y-auto space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedArea('');
                            setCustomArea('');
                            setAreaDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                            selectedArea === ''
                              ? 'bg-[#EFF6FF] text-[#2563EB]'
                              : 'text-[#64748B] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          Select Area
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedArea('ALL_AREAS');
                            setCustomArea('');
                            setAreaDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                            selectedArea === 'ALL_AREAS'
                              ? 'bg-[#2563EB] text-white'
                              : 'text-[#334155] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          All Areas (City-wide)
                        </button>

                        {filteredAreas.map((areaName) => (
                          <button
                            key={areaName}
                            type="button"
                            onClick={() => {
                              setSelectedArea(areaName);
                              setCustomArea('');
                              setAreaDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                              selectedArea === areaName
                                ? 'bg-[#2563EB] text-white'
                                : 'text-[#334155] hover:bg-[#F8FAFC]'
                            }`}
                          >
                            {areaName}
                          </button>
                        ))}

                        {filteredAreas.length === 0 && (
                          <p className="px-3 py-2 text-xs text-[#64748B]">
                            No matching locality in list.
                          </p>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedArea(CUSTOM_AREA_OPTION);
                            if (areaSearch.trim()) {
                              setCustomArea(areaSearch.trim());
                            }
                            setAreaDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold border-t border-[#E2E8F0] transition-colors ${
                            selectedArea === CUSTOM_AREA_OPTION
                              ? 'bg-[#EFF6FF] text-[#2563EB]'
                              : 'text-[#2563EB] hover:bg-[#EFF6FF]'
                          }`}
                        >
                          + Enter custom locality...
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedArea === CUSTOM_AREA_OPTION && (
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={customArea}
                      onChange={(e) => setCustomArea(e.target.value)}
                      placeholder="Enter custom area / locality (e.g. Sinhagad Road)"
                      className="saas-input mt-2"
                    />
                  )}
                </>
              ) : (
                <div className="space-y-2">
                  <select
                    required
                    disabled={!hasValidCity}
                    value={selectedArea}
                    onChange={(e) => {
                      const nextArea = e.target.value;
                      setSelectedArea(nextArea);
                      if (nextArea !== CUSTOM_AREA_OPTION) {
                        setCustomArea('');
                      }
                    }}
                    className={`saas-select disabled:cursor-not-allowed ${
                      selectedArea ? 'text-[#334155]' : 'text-[#64748B]'
                    }`}
                  >
                    <option value="">Select Area</option>
                    <option value="ALL_AREAS">All Areas (City-wide)</option>
                    <option value={CUSTOM_AREA_OPTION}>Custom Locality...</option>
                  </select>
                  {hasValidCity && selectedArea === CUSTOM_AREA_OPTION && (
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={customArea}
                      onChange={(e) => setCustomArea(e.target.value)}
                      placeholder="Enter custom area / locality"
                      className="saas-input"
                    />
                  )}
                </div>
              )}
            </div>

            {/* 3. Business Type */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Business Type
              </label>
              <div className="relative">
                <Briefcase className="h-4 w-4 text-[#64748B] absolute left-3.5 top-3 pointer-events-none" />
                <select
                  required
                  value={selectedCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setSelectedCategory(nextCat);
                    if (nextCat !== CUSTOM_CATEGORY_OPTION) {
                      setCustomKeyword('');
                    }
                  }}
                  className={`saas-select pl-10 ${
                    selectedCategory ? 'text-[#334155]' : 'text-[#64748B]'
                  }`}
                >
                  <option value="">Select Business Type</option>
                  <option value="ALL_BUSINESS_TYPES">
                    All Business Types (Multi-category area scan)
                  </option>
                  {(options.categories || FALLBACK_CATEGORIES).map((cat) => (
                    <option key={cat.key} value={cat.label}>
                      {cat.label}
                    </option>
                  ))}
                  <option value={CUSTOM_CATEGORY_OPTION}>Custom Keyword...</option>
                </select>
              </div>
              {selectedCategory === CUSTOM_CATEGORY_OPTION && (
                <input
                  type="text"
                  required
                  minLength={2}
                  value={customKeyword}
                  onChange={(e) => setCustomKeyword(e.target.value)}
                  placeholder="e.g. Hospitals, Dental Clinics, Coworking Spaces"
                  className="saas-input mt-2"
                />
              )}
            </div>

            {/* 4. Lead Limit */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Lead Limit (1–100)
              </label>
              <div className="relative">
                <SlidersHorizontal className="h-4 w-4 text-[#64748B] absolute left-3.5 top-3 pointer-events-none" />
                <input
                  type="number"
                  required
                  min={1}
                  max={100}
                  value={maxBusinesses}
                  onChange={(e) => setMaxBusinesses(e.target.value)}
                  className="saas-input pl-10"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-[#0F172A] mb-2">Target Criteria</p>
              <div className="space-y-2">
                {CRITERIA_OPTIONS.map((option) => {
                  const checked = targetCriteria.includes(option.value);
                  return (
                    <label
                      key={option.value}
                      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#2563EB]/40 bg-[#EFF6FF]/60 text-[#0F172A]'
                          : 'border-[#E2E8F0] bg-white text-[#64748B] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCriterion(option.value)}
                        className="rounded border-[#E2E8F0] text-[#2563EB] focus:ring-[#2563EB]"
                      />
                      <span className="text-xs font-medium">{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="saas-btn-primary w-full py-3"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              {submitting ? 'Starting Lead Search...' : 'Find Businesses'}
            </button>
          </form>
        </div>

        {/* Right: Live Results & Pipeline Monitor */}
        <div className="lg:col-span-7 space-y-5">
          {activeJob ? (
            <>
              <div className="saas-card p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Active Search Job • ID {activeJob.id}
                    </p>
                    <h2 className="text-lg font-bold text-[#0F172A] mt-0.5">
                      {activeJob.category} in {activeJob.location}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    {ACTIVE_STATUSES.has(activeJob.status) && (
                      <>
                        <Loader2 className="h-4 w-4 text-[#2563EB] animate-spin" />
                        <button
                          type="button"
                          disabled={cancelling}
                          onClick={handleCancelJob}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#DC2626] hover:bg-red-50 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {cancelling ? 'Stopping...' : 'Stop'}
                        </button>
                      </>
                    )}
                    {activeJob.status === 'COMPLETED' && (
                      <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                    )}
                    <StatusBadge status={activeJob.status} />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium text-[#64748B] mb-2">
                    <span>Pipeline Completion Progress</span>
                    <span className="font-bold text-[#2563EB] tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden border border-[#E2E8F0]">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-300 rounded-full"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <p className="text-xs font-medium text-[#64748B]">Unique Businesses Found</p>
                    <p className="text-2xl font-bold text-[#0F172A] mt-1.5 tabular-nums">
                      {discoveredCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#EFF6FF]/60 p-4">
                    <p className="text-xs font-medium text-[#64748B]">Processed Businesses</p>
                    <p className="text-2xl font-bold text-[#2563EB] mt-1.5 tabular-nums">
                      {processedCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E2E8F0] bg-red-50/40 p-4">
                    <p className="text-xs font-medium text-[#64748B]">Failed Businesses</p>
                    <p className="text-2xl font-bold text-[#DC2626] mt-1.5 tabular-nums">
                      {failedCount}
                    </p>
                  </div>
                </div>

                {discoveryProgress && (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0F172A]">
                        Category Discovery:{' '}
                        <span className="text-[#2563EB]">
                          {discoveryProgress.completedCategories ?? 0}/
                          {discoveryProgress.totalCategories ?? 1}
                        </span>
                        {discoveryProgress.currentCategory && ACTIVE_STATUSES.has(activeJob.status)
                          ? ` • Scanning: ${discoveryProgress.currentCategory}`
                          : ''}
                      </span>
                      <span className="text-[#64748B] font-medium tabular-nums">
                        Google Maps API Requests: {discoveryProgress.apiRequestsCount ?? 0}
                      </span>
                    </div>

                    {discoveryProgress.excludedAreaMismatches > 0 && (
                      <p className="text-[11px] text-[#64748B]">
                        Filtered out before AI analysis:{' '}
                        {discoveryProgress.excludedAreaMismatches} area mismatches.
                      </p>
                    )}

                    {Array.isArray(discoveryProgress.categoryResults) &&
                      discoveryProgress.categoryResults.length > 1 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {discoveryProgress.categoryResults.map((catRes) => (
                            <span
                              key={catRes.category}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] text-[#334155]"
                            >
                              <span>{catRes.category}:</span>
                              <strong className="text-[#2563EB]">+{catRes.added}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {activeJob.errorMessage && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800">
                    {activeJob.errorMessage}
                  </div>
                )}

                <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#64748B]">
                    {ACTIVE_STATUSES.has(activeJob.status)
                      ? 'Background agents are collecting details, analyzing websites, and scoring leads...'
                      : 'All filtered unique businesses are listed below and available in All Businesses.'}
                  </p>
                  <Link
                    to={`/businesses?searchJobId=${activeJob.id}`}
                    className="saas-btn-primary"
                  >
                    Open in All Businesses
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              {/* Matching Business Results */}
              <div className="saas-card p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Discovered Business Results ({discoveredBusinesses.length})
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      Deduplicated businesses matching your area, website, and category filters
                    </p>
                  </div>
                  {businessesLoading && (
                    <Loader2 className="h-4 w-4 text-[#2563EB] animate-spin shrink-0" />
                  )}
                </div>

                {discoveredBusinesses.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-4 text-center">
                    {ACTIVE_STATUSES.has(activeJob.status)
                      ? 'Waiting for Google Maps discovery results...'
                      : 'No businesses matched the selected filters.'}
                  </p>
                ) : (
                  <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
                    {discoveredBusinesses.map((biz) => {
                      const verified = biz.verifiedData || {};
                      const areaDisplay =
                        verified.area || biz.unverifiedData?.inferredArea || '—';
                      const pincodeDisplay = verified.pincode || '—';
                      const mapsUrl = verified.googleMapsUrl || null;
                      const leadStage = biz.lead?.crmStatus || biz.processingStatus;
                      const leadScore = biz.lead?.leadScore;

                      return (
                        <div
                          key={biz.id}
                          className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-4 space-y-2.5 hover:border-blue-200 transition-colors"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="text-sm font-bold text-[#0F172A]">{biz.name}</h4>
                              <p className="text-xs font-medium text-[#2563EB] mt-0.5">
                                {biz.category}
                                {areaDisplay !== '—' ? ` • ${areaDisplay}` : ''}
                                {biz.city ? `, ${biz.city}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {leadScore !== undefined && leadScore !== null && (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EFF6FF] text-[#2563EB] border border-blue-200 tabular-nums">
                                  Score: {leadScore}/100
                                </span>
                              )}
                              <StatusBadge status={leadStage} />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#334155]">
                            <p className="sm:col-span-2">
                              <span className="text-[#64748B] font-medium">Address:</span>{' '}
                              {biz.address || '—'}
                              {pincodeDisplay !== '—' ? ` (PIN: ${pincodeDisplay})` : ''}
                            </p>
                            <p className="flex items-center gap-1.5">
                              <Phone className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
                              <span>{biz.phone || '—'}</span>
                            </p>
                            <p className="flex items-center gap-1.5">
                              <Star className="h-3.5 w-3.5 text-[#F59E0B] shrink-0" />
                              <span>
                                {biz.rating !== null && biz.rating !== undefined
                                  ? `${biz.rating} (${biz.reviewCount ?? 0} reviews)`
                                  : '—'}
                              </span>
                            </p>
                            <p className="flex items-center gap-1.5 truncate">
                              <Globe className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
                              {biz.websiteUrl ? (
                                <a
                                  href={biz.websiteUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#2563EB] font-medium hover:underline truncate"
                                >
                                  {biz.websiteUrl}
                                </a>
                              ) : (
                                <span className="text-[#F59E0B] font-medium">No Website</span>
                              )}
                            </p>
                            <p className="flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
                              {mapsUrl ? (
                                <a
                                  href={mapsUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[#2563EB] font-medium hover:underline"
                                >
                                  Open in Google Maps
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              ) : (
                                <span className="text-[#64748B]">Google Maps URL unavailable</span>
                              )}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              icon={Building2}
              title="Ready to discover Google Maps leads"
              description="Choose a City, Area/Locality (or All Areas), Business Type (including All Business Types), and Lead Limit to start discovering verified local businesses."
              action={
                <Link to="/businesses" className="saas-btn-secondary">
                  Browse Existing Businesses
                </Link>
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
