/**
 * Normalizes a website URL string and validates its syntax.
 * Returns { normalizedUrl, isValid, rawValue }.
 */
function normalizeWebsiteUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { normalizedUrl: null, isValid: false, rawValue: null };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { normalizedUrl: null, isValid: false, rawValue: null };
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) {
      return { normalizedUrl: null, isValid: false, rawValue: trimmed };
    }

    parsed.hostname = parsed.hostname.toLowerCase();
    // Preserve path without trailing slash unless root
    const pathname = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    const normalizedUrl = `${parsed.protocol}//${parsed.host}${pathname}${parsed.search}`;

    return { normalizedUrl, isValid: true, rawValue: trimmed };
  } catch {
    return { normalizedUrl: null, isValid: false, rawValue: trimmed };
  }
}

/**
 * Normalizes phone number strings while keeping leading '+' if present.
 * Returns { normalizedPhone, isValid, rawValue }.
 */
function normalizePhoneNumber(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { normalizedPhone: null, isValid: false, rawValue: null };
  }

  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { normalizedPhone: null, isValid: false, rawValue: null };
  }

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  if (digits.length < 7 || digits.length > 15) {
    return { normalizedPhone: null, isValid: false, rawValue: trimmed };
  }

  return {
    normalizedPhone: `${hasPlus ? '+' : ''}${digits}`,
    isValid: true,
    rawValue: trimmed,
  };
}

/**
 * Extracts city name from Google Place address_components (verified) or formatted_address (inferred).
 */
function extractCity(addressComponents, formattedAddress) {
  if (Array.isArray(addressComponents)) {
    const locality = addressComponents.find(
      (comp) => Array.isArray(comp.types) && comp.types.includes('locality')
    );
    if (locality?.long_name) {
      return { city: locality.long_name.trim(), verified: true };
    }

    const adminLevel2 = addressComponents.find(
      (comp) =>
        Array.isArray(comp.types) && comp.types.includes('administrative_area_level_2')
    );
    if (adminLevel2?.long_name) {
      return { city: adminLevel2.long_name.trim(), verified: true };
    }
  }

  if (typeof formattedAddress === 'string' && formattedAddress.trim()) {
    const parts = formattedAddress
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      // Heuristic: city typically appears before state/postal/country near the end
      const candidate = parts.length >= 3 ? parts[parts.length - 3] : parts[0];
      const cleaned = candidate.replace(/\b\d{4,6}\b/g, '').trim();
      if (cleaned) {
        return { city: cleaned, verified: false };
      }
    }
  }

  return { city: null, verified: false };
}

/**
 * Extracts structured address components (area/locality, city, state, pincode) from Google Places data.
 */
function extractStructuredAddress(addressComponents, formattedAddress) {
  const getComponent = (types) => {
    if (!Array.isArray(addressComponents)) return null;
    return addressComponents.find(
      (comp) => Array.isArray(comp.types) && types.some((t) => comp.types.includes(t))
    );
  };

  const cityInfo = extractCity(addressComponents, formattedAddress);
  const areaComp = getComponent([
    'sublocality_level_1',
    'sublocality',
    'sublocality_level_2',
    'neighborhood',
  ]);
  const stateComp = getComponent(['administrative_area_level_1']);
  const postalComp = getComponent(['postal_code']);

  let inferredPincode = null;
  if (!postalComp?.long_name && typeof formattedAddress === 'string') {
    const pinMatch = formattedAddress.match(/\b(\d{6})\b/);
    if (pinMatch) {
      inferredPincode = pinMatch[1];
    }
  }

  return {
    area: areaComp?.long_name ? areaComp.long_name.trim() : null,
    areaVerified: Boolean(areaComp?.long_name),
    city: cityInfo.city,
    cityVerified: cityInfo.verified,
    state: stateComp?.long_name ? stateComp.long_name.trim() : null,
    pincode: postalComp?.long_name ? postalComp.long_name.trim() : inferredPincode,
  };
}

/**
 * Validates whether a Google Place matches the requested city/area without inventing missing fields.
 * When a specific area (e.g. Baner) is selected, checks structured address_components and formatted_address.
 */
function matchesSelectedArea(place, { city, area } = {}) {
  const cleanArea = typeof area === 'string' ? area.trim() : '';
  const cleanCity = typeof city === 'string' ? city.trim() : '';
  const isAllAreas = !cleanArea || cleanArea.toLowerCase() === 'all_areas' || cleanArea.toLowerCase() === 'all areas';

  const structured = extractStructuredAddress(
    place?.address_components,
    place?.formatted_address
  );

  const componentText = Array.isArray(place?.address_components)
    ? place.address_components
        .map((c) => `${c.long_name || ''} ${c.short_name || ''}`.trim().toLowerCase())
        .join(' ')
    : '';
  const formattedLower = String(place?.formatted_address || '').toLowerCase();

  // If a specific city is requested and structured/formatted address clearly points to a different city, exclude it
  if (cleanCity) {
    const targetCity = cleanCity.toLowerCase();
    if (structured.city && structured.cityVerified) {
      const bizCity = structured.city.toLowerCase();
      const sameCity =
        bizCity.includes(targetCity) ||
        targetCity.includes(bizCity) ||
        formattedLower.includes(targetCity);
      if (!sameCity) {
        return { matches: false, reason: `City mismatch (${structured.city})`, structured };
      }
    }
  }

  if (isAllAreas) {
    return { matches: true, reason: null, structured };
  }

  const targetArea = cleanArea.toLowerCase();
  const areaMatchesStructured =
    structured.area &&
    (structured.area.toLowerCase().includes(targetArea) ||
      targetArea.includes(structured.area.toLowerCase()));
  const areaMatchesComponents = componentText.includes(targetArea);
  const areaMatchesFormatted = formattedLower.includes(targetArea);

  if (areaMatchesStructured || areaMatchesComponents || areaMatchesFormatted) {
    return { matches: true, reason: null, structured };
  }

  // If structured sublocality exists and explicitly names a different area, exclude mismatch
  if (structured.area) {
    return {
      matches: false,
      reason: `Area mismatch (${structured.area} != ${cleanArea})`,
      structured,
    };
  }

  // If formatted_address is present without mentioning the target area, exclude nearby mismatched records
  if (formattedLower) {
    return {
      matches: false,
      reason: `Formatted address does not include ${cleanArea}`,
      structured,
    };
  }

  return { matches: true, reason: null, structured };
}

/**
 * Deduplicates Google Place items by place_id while preserving first-seen order.
 */
function deduplicatePlaces(places) {
  if (!Array.isArray(places)) return [];
  const seen = new Set();
  const unique = [];

  for (const place of places) {
    const placeId = place?.place_id;
    if (!placeId || seen.has(placeId)) {
      continue;
    }
    seen.add(placeId);
    unique.push(place);
  }

  return unique;
}

module.exports = {
  normalizeWebsiteUrl,
  normalizePhoneNumber,
  extractCity,
  extractStructuredAddress,
  matchesSelectedArea,
  deduplicatePlaces,
};
