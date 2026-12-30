const ALL_BUSINESS_TYPES_KEY = 'ALL_BUSINESS_TYPES';
const ALL_AREAS_KEY = 'ALL_AREAS';

const SUPPORTED_BUSINESS_CATEGORIES = [
  { key: 'restaurants_cafes', label: 'Restaurants and cafes', query: 'Restaurants and cafes' },
  { key: 'hospitals_clinics', label: 'Hospitals and clinics', query: 'Hospitals and clinics' },
  { key: 'schools_colleges', label: 'Schools and colleges', query: 'Schools and colleges' },
  {
    key: 'coaching_tuition',
    label: 'Coaching classes and tuition classes',
    query: 'Coaching classes and tuition classes',
  },
  { key: 'gyms_fitness', label: 'Gyms and fitness centers', query: 'Gyms and fitness centers' },
  { key: 'salons_beauty', label: 'Salons and beauty parlours', query: 'Salons and beauty parlours' },
  { key: 'hotels_accommodation', label: 'Hotels and accommodation', query: 'Hotels and resorts' },
  { key: 'it_software', label: 'IT companies and software services', query: 'IT companies and software services' },
  { key: 'real_estate', label: 'Real estate agencies', query: 'Real estate agencies' },
  { key: 'digital_marketing', label: 'Digital marketing agencies', query: 'Digital marketing agencies' },
  { key: 'automobile_services', label: 'Automobile services', query: 'Automobile repair and car service centers' },
  { key: 'shopping_retail', label: 'Shopping malls and retail stores', query: 'Shopping malls and retail stores' },
  { key: 'supermarkets', label: 'Supermarkets', query: 'Supermarkets and grocery stores' },
  { key: 'furniture_shops', label: 'Furniture shops', query: 'Furniture shops' },
  { key: 'medical_stores', label: 'Medical stores', query: 'Medical stores and pharmacies' },
  { key: 'banks_finance', label: 'Banks and financial services', query: 'Banks and financial services' },
  { key: 'travel_agencies', label: 'Travel agencies', query: 'Travel agencies and tour operators' },
  { key: 'construction', label: 'Construction businesses', query: 'Construction companies and builders' },
  { key: 'event_management', label: 'Event management businesses', query: 'Event management companies' },
  { key: 'photography_studios', label: 'Photography studios', query: 'Photography studios' },
  { key: 'repair_maintenance', label: 'Repair and maintenance services', query: 'Repair and maintenance services' },
  { key: 'professional_services', label: 'Professional services', query: 'Chartered accountants lawyers and consultants' },
  { key: 'dental_diagnostics', label: 'Dental clinics and diagnostic labs', query: 'Dental clinics and diagnostic labs' },
];

const PUNE_AREAS = [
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
];

const CITY_AREAS_MAP = {
  Pune: PUNE_AREAS,
  Mumbai: ['Andheri', 'Bandra', 'Powai', 'Lower Parel', 'Dadar', 'Borivali', 'Malad', 'Thane'],
  Bengaluru: ['Koramangala', 'Indiranagar', 'Whitefield', 'HSR Layout', 'Electronic City', 'Jayanagar', 'Marathahalli'],
  Hyderabad: ['Gachibowli', 'HITEC City', 'Madhapur', 'Banjara Hills', 'Jubilee Hills', 'Kondapur'],
  Delhi: ['Connaught Place', 'Saket', 'Dwarka', 'Rohini', 'Karol Bagh', 'Lajpat Nagar'],
};

function isAllBusinessTypesSelection(category) {
  const normalized = String(category || '').trim().toLowerCase();
  return (
    normalized === 'all_business_types' ||
    normalized === 'all business types' ||
    normalized === 'all'
  );
}

function isAllAreasSelection(area) {
  const normalized = String(area || '').trim().toLowerCase();
  return !normalized || normalized === 'all_areas' || normalized === 'all areas';
}

function resolveSearchCategories(categoryInput, customKeyword) {
  if (isAllBusinessTypesSelection(categoryInput)) {
    return SUPPORTED_BUSINESS_CATEGORIES.map((item) => ({
      label: item.label,
      query: item.query,
    }));
  }

  const resolved = String(customKeyword || categoryInput || '').trim();
  return resolved ? [{ label: resolved, query: resolved }] : [];
}

function buildLocationQuery({ location, city, area }) {
  const cleanArea = !isAllAreasSelection(area) ? String(area).trim() : '';
  const cleanCity = city ? String(city).trim() : '';
  if (cleanArea && cleanCity) {
    return `${cleanArea}, ${cleanCity}`;
  }
  if (cleanCity) {
    return cleanCity;
  }
  return String(location || '').trim();
}

function getSearchOptionsConfig() {
  return {
    allBusinessTypesKey: ALL_BUSINESS_TYPES_KEY,
    allAreasKey: ALL_AREAS_KEY,
    categories: SUPPORTED_BUSINESS_CATEGORIES,
    cities: Object.keys(CITY_AREAS_MAP),
    areasByCity: CITY_AREAS_MAP,
  };
}

module.exports = {
  ALL_BUSINESS_TYPES_KEY,
  ALL_AREAS_KEY,
  SUPPORTED_BUSINESS_CATEGORIES,
  PUNE_AREAS,
  CITY_AREAS_MAP,
  isAllBusinessTypesSelection,
  isAllAreasSelection,
  resolveSearchCategories,
  buildLocationQuery,
  getSearchOptionsConfig,
};
