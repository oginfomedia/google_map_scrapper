const { prisma: defaultPrisma } = require('../config/prisma');
const defaultMapsService = require('../services/mapsPlacesService');
const defaultQueues = require('../queues');
const { syncSearchJobCompletion } = require('../services/searchJobProgressService');
const {
  normalizeWebsiteUrl,
  normalizePhoneNumber,
  extractStructuredAddress,
} = require('../utils/normalizers');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

/**
 * Module 2: Data Collection Agent
 * Fetches detailed Place info, validates & normalizes fields, separates verified vs unverified data,
 * records missing fields, and enqueues Website Analysis.
 */
async function runDataCollection({ businessId, searchJobId, userId }, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const mapsService = deps.mapsService || defaultMapsService;
  const getQueue = deps.getQueue || defaultQueues.getQueue;

  const business = await prisma.business.findFirst({
    where: { id: businessId, userId },
  });

  if (!business) {
    throw new AppError('Business record not found', 404, 'BUSINESS_NOT_FOUND');
  }

  const execution = await prisma.workflowExecution.create({
    data: {
      userId,
      searchJobId: searchJobId || business.searchJobId,
      businessId: business.id,
      stage: 'DATA_COLLECTION',
      status: 'RUNNING',
      attempts: 1,
      startedAt: new Date(),
    },
  });

  try {
    const details = await mapsService.getPlaceDetails(business.googlePlaceId);

    const rawPhone = details.international_phone_number || details.formatted_phone_number || null;
    const phoneResult = normalizePhoneNumber(rawPhone);
    const websiteResult = normalizeWebsiteUrl(details.website || null);
    const address = details.formatted_address || business.address || null;
    const structured = extractStructuredAddress(details.address_components, address);

    const openingHours = details.opening_hours
      ? {
          openNow: details.opening_hours.open_now ?? null,
          weekdayText: details.opening_hours.weekday_text || [],
        }
      : null;

    const existingVerified = business.verifiedData && typeof business.verifiedData === 'object'
      ? business.verifiedData
      : {};
    const existingLocation =
      typeof details.latitude === 'number' && typeof details.longitude === 'number'
        ? { latitude: details.latitude, longitude: details.longitude }
        : existingVerified.location || null;
    const googleMapsUrl = details.google_maps_url || existingVerified.googleMapsUrl || null;
    const areaValue = structured.area || existingVerified.area || null;
    const areaVerified = structured.areaVerified || Boolean(existingVerified.area);

    const verifiedData = {
      googlePlaceId: business.googlePlaceId,
      name: details.name || business.name,
      category: business.category,
      ...(existingVerified.matchedCategory ? { matchedCategory: existingVerified.matchedCategory } : {}),
      ...(Array.isArray(details.types) && details.types.length > 0
        ? { types: details.types }
        : existingVerified.types
          ? { types: existingVerified.types }
          : {}),
      ...(address ? { address } : {}),
      ...(areaVerified && areaValue ? { area: areaValue } : {}),
      ...(structured.cityVerified && structured.city ? { city: structured.city } : {}),
      ...(structured.state ? { state: structured.state } : existingVerified.state ? { state: existingVerified.state } : {}),
      ...(structured.pincode ? { pincode: structured.pincode } : existingVerified.pincode ? { pincode: existingVerified.pincode } : {}),
      ...(phoneResult.isValid ? { phone: phoneResult.normalizedPhone } : {}),
      ...(websiteResult.isValid ? { websiteUrl: websiteResult.normalizedUrl } : {}),
      ...(googleMapsUrl ? { googleMapsUrl } : {}),
      ...(existingLocation ? { location: existingLocation } : {}),
      ...(typeof details.rating === 'number' ? { rating: details.rating } : {}),
      ...(typeof details.user_ratings_total === 'number'
        ? { reviewCount: details.user_ratings_total }
        : {}),
      ...(openingHours ? { openingHours } : {}),
      ...(details.business_status ? { businessStatus: details.business_status } : {}),
    };

    const unverifiedData = {
      ...(!areaVerified && areaValue ? { inferredArea: areaValue } : {}),
      ...(!structured.cityVerified && structured.city ? { inferredCity: structured.city } : {}),
      ...(phoneResult.rawValue && !phoneResult.isValid
        ? { unverifiedPhone: phoneResult.rawValue }
        : {}),
      ...(websiteResult.rawValue && !websiteResult.isValid
        ? { unverifiedWebsiteUrl: websiteResult.rawValue }
        : {}),
    };

    const missingFields = [];
    if (!address) missingFields.push('address');
    if (!structured.city) missingFields.push('city');
    if (!phoneResult.isValid) missingFields.push('phone');
    if (!websiteResult.isValid) missingFields.push('websiteUrl');
    if (!openingHours) missingFields.push('openingHours');

    let dataStatus = 'UNVERIFIED';
    if (missingFields.length === 0 && Object.keys(unverifiedData).length === 0) {
      dataStatus = 'VERIFIED';
    } else if (Object.keys(verifiedData).length > 3) {
      dataStatus = 'PARTIAL';
    }

    const updatedBusiness = await prisma.business.update({
      where: { id: business.id },
      data: {
        name: details.name || business.name,
        address,
        city: structured.city,
        phone: phoneResult.normalizedPhone,
        websiteUrl: websiteResult.normalizedUrl,
        rating: typeof details.rating === 'number' ? details.rating : business.rating,
        reviewCount:
          typeof details.user_ratings_total === 'number'
            ? details.user_ratings_total
            : business.reviewCount,
        openingHours,
        verifiedData,
        unverifiedData,
        missingFields,
        dataStatus,
        processingStatus: 'COLLECTED',
        lastError: null,
      },
    });

    await prisma.workflowExecution.update({
      where: { id: execution.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
      },
    });

    const analysisQueue = getQueue(defaultQueues.QUEUE_NAMES.WEBSITE_ANALYSIS);
    const nextJob = await analysisQueue.add(
      'analyze-website',
      {
        businessId: updatedBusiness.id,
        searchJobId: updatedBusiness.searchJobId,
        userId,
      },
      { jobId: `analyze_${updatedBusiness.searchJobId}_${updatedBusiness.id}` }
    );

    await prisma.workflowExecution.create({
      data: {
        userId,
        searchJobId: updatedBusiness.searchJobId,
        businessId: updatedBusiness.id,
        stage: 'WEBSITE_ANALYSIS',
        bullJobId: String(nextJob.id || ''),
        status: 'QUEUED',
      },
    });

    return updatedBusiness;
  } catch (error) {
    logger.error('Data collection failed for business', {
      businessId: business.id,
      error: error.message,
    });

    await prisma.business.update({
      where: { id: business.id },
      data: {
        processingStatus: 'FAILED',
        lastError: error.message,
      },
    });

    await prisma.workflowExecution.update({
      where: { id: execution.id },
      data: {
        status: 'FAILED',
        errorMessage: error.message,
        completedAt: new Date(),
      },
    });

    await syncSearchJobCompletion(searchJobId || business.searchJobId, prisma);
    return null;
  }
}

module.exports = { runDataCollection };
