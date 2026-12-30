const axios = require('axios');
const { env } = require('../config/env');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');
const { deduplicatePlaces, matchesSelectedArea, normalizeWebsiteUrl } = require('../utils/normalizers');

const PLACES_V1_BASE_URL = 'https://places.googleapis.com/v1';

const TEXT_SEARCH_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.addressComponents',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.rating',
  'places.userRatingCount',
  'places.regularOpeningHours',
  'places.types',
  'places.businessStatus',
  'places.googleMapsUri',
  'places.location',
  'nextPageToken',
].join(',');

const PLACE_DETAILS_FIELD_MASK = [
  'id',
  'displayName',
  'formattedAddress',
  'addressComponents',
  'nationalPhoneNumber',
  'internationalPhoneNumber',
  'websiteUri',
  'rating',
  'userRatingCount',
  'regularOpeningHours',
  'types',
  'businessStatus',
  'googleMapsUri',
  'location',
].join(',');

function isGoogleMapsConfigured() {
  return Boolean(env.GOOGLE_MAPS_API_KEY && env.GOOGLE_MAPS_API_KEY.trim().length > 0);
}

function assertGoogleMapsConfigured() {
  if (!isGoogleMapsConfigured()) {
    throw new AppError(
      'Google Maps Places API is not configured. Please add GOOGLE_MAPS_API_KEY to backend/.env.',
      503,
      'GOOGLE_MAPS_NOT_CONFIGURED'
    );
  }
}

function normalizeAddressComponents(components) {
  if (!Array.isArray(components)) return null;
  return components.map((comp) => ({
    long_name: comp.longText || comp.long_name || '',
    short_name: comp.shortText || comp.short_name || '',
    types: Array.isArray(comp.types) ? comp.types : [],
  }));
}

function normalizeV1Place(raw) {
  if (!raw) return null;
  return {
    place_id: raw.id || raw.place_id,
    name: raw.displayName?.text || raw.name || 'Unnamed Business',
    formatted_address: raw.formattedAddress || raw.formatted_address || null,
    address_components: normalizeAddressComponents(
      raw.addressComponents || raw.address_components
    ),
    formatted_phone_number: raw.nationalPhoneNumber || raw.formatted_phone_number || null,
    international_phone_number:
      raw.internationalPhoneNumber || raw.international_phone_number || null,
    website: raw.websiteUri || raw.website || null,
    rating: typeof raw.rating === 'number' ? raw.rating : null,
    user_ratings_total:
      typeof raw.userRatingCount === 'number'
        ? raw.userRatingCount
        : typeof raw.user_ratings_total === 'number'
          ? raw.user_ratings_total
          : null,
    opening_hours: raw.regularOpeningHours
      ? {
          open_now: raw.regularOpeningHours.openNow ?? null,
          weekday_text: raw.regularOpeningHours.weekdayDescriptions || [],
        }
      : raw.opening_hours || null,
    types: Array.isArray(raw.types) ? raw.types : [],
    business_status: raw.businessStatus || raw.business_status || null,
    google_maps_url: raw.googleMapsUri || raw.google_maps_url || null,
    latitude:
      typeof raw.location?.latitude === 'number'
        ? raw.location.latitude
        : typeof raw.latitude === 'number'
          ? raw.latitude
          : null,
    longitude:
      typeof raw.location?.longitude === 'number'
        ? raw.location.longitude
        : typeof raw.longitude === 'number'
          ? raw.longitude
          : null,
  };
}

function mapPlacesV1HttpError(error, actionLabel) {
  if (error.response) {
    const httpStatus = error.response.status;
    const apiErr = error.response.data?.error || {};
    const grpcStatus = apiErr.status || '';
    const message = apiErr.message || error.message;

    if (httpStatus === 429 || grpcStatus === 'RESOURCE_EXHAUSTED') {
      return new AppError(
        message || 'Google Maps Places API quota or rate limit reached.',
        429,
        'GOOGLE_MAPS_RATE_LIMIT'
      );
    }
    if (
      httpStatus === 401 ||
      httpStatus === 403 ||
      grpcStatus === 'PERMISSION_DENIED' ||
      grpcStatus === 'UNAUTHENTICATED'
    ) {
      return new AppError(
        message || 'Google Maps Places API key is invalid or Places API (New) is not enabled.',
        503,
        'GOOGLE_MAPS_AUTH_ERROR'
      );
    }
    if (httpStatus === 400 || grpcStatus === 'INVALID_ARGUMENT') {
      return new AppError(
        message || 'Invalid Google Maps Places API search request.',
        400,
        'GOOGLE_MAPS_INVALID_REQUEST'
      );
    }
    return new AppError(
      message || `Google Maps Places API failed with HTTP ${httpStatus}`,
      502,
      'GOOGLE_MAPS_API_ERROR'
    );
  }

  return new AppError(
    `Failed to ${actionLabel}: ${error.message}`,
    502,
    'GOOGLE_MAPS_NETWORK_ERROR'
  );
}

/**
 * Searches Google Maps Places API (New) Text Search with pagination up to maxBusinesses.
 */
async function searchBusinesses(
  { category, location, maxBusinesses = 20 },
  options = {}
) {
  assertGoogleMapsConfigured();

  const httpClient = options.httpClient || axios;
  const limit = Math.max(1, Math.min(Number(maxBusinesses) || 20, 100));
  const textQuery = `${category.trim()} in ${location.trim()}`;

  const collected = [];
  let pageToken = null;
  let pageCount = 0;
  const maxPages = 5;

  while (collected.length < limit && pageCount < maxPages) {
    const remaining = limit - collected.length;
    const body = {
      textQuery,
      pageSize: Math.min(remaining, 20),
      ...(pageToken ? { pageToken } : {}),
    };

    let response;
    try {
      if (typeof options.onApiRequest === 'function') {
        options.onApiRequest({ type: 'text_search', query: textQuery, page: pageCount + 1 });
      }
      response = await httpClient.post(`${PLACES_V1_BASE_URL}/places:searchText`, body, {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask': TEXT_SEARCH_FIELD_MASK,
        },
        timeout: 12000,
      });
    } catch (error) {
      throw mapPlacesV1HttpError(error, 'reach Google Maps Places API');
    }

    const data = response.data || {};
    const places = Array.isArray(data.places) ? data.places.map(normalizeV1Place).filter(Boolean) : [];
    if (places.length === 0) {
      break;
    }

    collected.push(...places);
    pageCount += 1;

    logger.info('Fetched Google Places (New) search page', {
      query: textQuery,
      pageCount,
      pageResults: places.length,
    });

    if (!data.nextPageToken || collected.length >= limit) {
      break;
    }
    pageToken = data.nextPageToken;
  }

  return deduplicatePlaces(collected).slice(0, limit);
}

/**
 * Fetches detailed business metadata for a single Google Place ID using Places API (New).
 */
async function getPlaceDetails(placeId, options = {}) {
  assertGoogleMapsConfigured();

  if (!placeId) {
    throw new AppError('Google Place ID is required', 400, 'INVALID_PLACE_ID');
  }

  const httpClient = options.httpClient || axios;

  let response;
  try {
    response = await httpClient.get(
      `${PLACES_V1_BASE_URL}/places/${encodeURIComponent(placeId)}`,
      {
        headers: {
          'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY,
          'X-Goog-FieldMask': PLACE_DETAILS_FIELD_MASK,
        },
        timeout: 12000,
      }
    );
  } catch (error) {
    throw mapPlacesV1HttpError(error, 'fetch Place Details');
  }

  const normalized = normalizeV1Place(response.data);
  if (!normalized || !normalized.place_id) {
    throw new AppError('Invalid Place Details response from Google Maps', 502, 'GOOGLE_MAPS_API_ERROR');
  }

  return normalized;
}

function matchesHasWebsiteFilter(place, hasWebsite = 'all') {
  if (!hasWebsite || hasWebsite === 'all') {
    return true;
  }
  const websiteCheck = normalizeWebsiteUrl(place?.website || place?.websiteUri || null);
  const hasValidWebsite = websiteCheck.isValid;
  if (hasWebsite === 'true') return hasValidWebsite;
  if (hasWebsite === 'false') return !hasValidWebsite;
  return true;
}

/**
 * Searches one or many categories in a target city/area, deduplicates by place_id,
 * validates area bounds, applies Has Website pre-filtering, and stops at maxBusinesses.
 */
async function searchBusinessesForDiscovery(
  {
    categories = [],
    location,
    city,
    area,
    maxBusinesses = 20,
    hasWebsite = 'all',
    shouldStop,
    onProgress,
  },
  options = {}
) {
  const searchFn = options.searchFn || searchBusinesses;
  const targetLimit = Math.max(1, Math.min(Number(maxBusinesses) || 20, 100));
  const list = Array.isArray(categories) ? categories : [];

  const seenPlaceIds = new Set();
  const uniqueMatched = [];
  const categoryResults = [];
  let apiRequestsCount = 0;
  let excludedAreaMismatches = 0;
  let excludedWebsiteFilter = 0;
  let cancelled = false;

  const isMultiCategory = list.length > 1;
  const needsExtraHeadroom =
    hasWebsite !== 'all' ||
    (typeof area === 'string' &&
      area.trim().length > 0 &&
      !['all_areas', 'all areas'].includes(area.trim().toLowerCase()));

  for (let i = 0; i < list.length; i += 1) {
    if (uniqueMatched.length >= targetLimit) {
      break;
    }
    if (typeof shouldStop === 'function' && (await shouldStop())) {
      cancelled = true;
      break;
    }

    const cat = list[i];
    const remaining = targetLimit - uniqueMatched.length;
    const perCategoryLimit = isMultiCategory
      ? Math.min(20, Math.max(remaining * (needsExtraHeadroom ? 2 : 1), 10))
      : needsExtraHeadroom
        ? Math.min(100, Math.max(targetLimit * 2, 20))
        : targetLimit;

    let rawPlaces = [];
    let categoryError = null;

    try {
      rawPlaces = await searchFn(
        {
          category: cat.query || cat.label,
          location,
          maxBusinesses: perCategoryLimit,
        },
        {
          ...options,
          onApiRequest: () => {
            apiRequestsCount += 1;
          },
        }
      );
      if (options.searchFn) {
        apiRequestsCount += 1;
      }
    } catch (err) {
      // For single category, rethrow immediately; for multi-category, record and continue if others succeed
      if (!isMultiCategory) {
        throw err;
      }
      categoryError = err.message;
      logger.warn('Category search failed during All Business Types scan', {
        category: cat.label,
        location,
        error: err.message,
      });
    }

    let addedForCategory = 0;
    let duplicatesSkipped = 0;

    for (const place of rawPlaces) {
      if (uniqueMatched.length >= targetLimit) {
        break;
      }
      const placeId = place?.place_id;
      if (!placeId) continue;

      if (seenPlaceIds.has(placeId)) {
        duplicatesSkipped += 1;
        continue;
      }
      seenPlaceIds.add(placeId);

      const areaCheck = matchesSelectedArea(place, { city, area });
      if (!areaCheck.matches) {
        excludedAreaMismatches += 1;
        continue;
      }

      if (!matchesHasWebsiteFilter(place, hasWebsite)) {
        excludedWebsiteFilter += 1;
        continue;
      }

      uniqueMatched.push({
        ...place,
        matchedCategory: cat.label || cat.query,
        structuredAddress: areaCheck.structured,
      });
      addedForCategory += 1;
    }

    categoryResults.push({
      category: cat.label || cat.query,
      fetched: rawPlaces.length,
      added: addedForCategory,
      duplicatesSkipped,
      ...(categoryError ? { error: categoryError } : {}),
    });

    if (typeof onProgress === 'function') {
      await onProgress({
        completedCategories: i + 1,
        totalCategories: list.length,
        currentCategory: cat.label || cat.query,
        apiRequestsCount,
        uniqueBusinessesFound: uniqueMatched.length,
        excludedAreaMismatches,
        excludedWebsiteFilter,
        categoryResults,
      });
    }
  }

  return {
    places: uniqueMatched.slice(0, targetLimit),
    stats: {
      completedCategories: categoryResults.length,
      totalCategories: list.length,
      apiRequestsCount,
      uniqueBusinessesFound: uniqueMatched.length,
      excludedAreaMismatches,
      excludedWebsiteFilter,
      cancelled,
      categoryResults,
    },
  };
}

module.exports = {
  isGoogleMapsConfigured,
  assertGoogleMapsConfigured,
  searchBusinesses,
  searchBusinessesForDiscovery,
  getPlaceDetails,
};
