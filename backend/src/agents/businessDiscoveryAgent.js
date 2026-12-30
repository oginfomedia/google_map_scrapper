const { prisma: defaultPrisma } = require('../config/prisma');
const defaultMapsService = require('../services/mapsPlacesService');
const defaultQueues = require('../queues');
const {
  extractStructuredAddress,
  normalizePhoneNumber,
  normalizeWebsiteUrl,
  matchesSelectedArea,
} = require('../utils/normalizers');
const {
  resolveSearchCategories,
  isAllBusinessTypesSelection,
} = require('../config/discoveryConfig');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

/**
 * Module 1: Business Discovery Agent
 * Queries Google Maps Places API (single category or All Business Types), deduplicates Place IDs,
 * validates area & Has Website filter, persists Business records, and fans out data collection jobs.
 */
async function runBusinessDiscovery({ searchJobId, userId, searchConfig: jobSearchConfig }, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const mapsService = deps.mapsService || defaultMapsService;
  const getQueue = deps.getQueue || defaultQueues.getQueue;

  const searchJob = await prisma.searchJob.findFirst({
    where: { id: searchJobId, userId },
  });

  if (!searchJob) {
    throw new AppError('Search job not found', 404, 'SEARCH_JOB_NOT_FOUND');
  }

  // Respect pre-run cancellation
  if (['FAILED', 'PARTIAL', 'COMPLETED'].includes(searchJob.status) && searchJob.errorMessage === 'Cancelled by user') {
    return {
      searchJob,
      discoveredCount: searchJob.discoveredCount || 0,
      failedCount: searchJob.failedCount || 0,
      cancelled: true,
    };
  }

  const existingDiscoveryExec =
    Array.isArray(searchJob.workflowExecutions)
      ? searchJob.workflowExecutions.find(
          (w) => w.stage === 'DISCOVERY' && w.tokenUsage?.searchConfig
        )
      : null;

  const searchConfig = jobSearchConfig ||
    existingDiscoveryExec?.tokenUsage?.searchConfig || {
      categoryInput: searchJob.category,
      customKeyword: '',
      city: '',
      area: '',
      hasWebsite: 'all',
    };

  const categories = resolveSearchCategories(
    searchConfig.categoryInput || searchJob.category,
    searchConfig.customKeyword
  );
  const isAllBusinessTypes = isAllBusinessTypesSelection(
    searchConfig.categoryInput || searchJob.category
  );

  await prisma.searchJob.update({
    where: { id: searchJob.id },
    data: {
      status: 'DISCOVERING',
      startedAt: searchJob.startedAt || new Date(),
      errorMessage: null,
    },
  });

  let executionLog = await prisma.workflowExecution.create({
    data: {
      userId,
      searchJobId: searchJob.id,
      stage: 'DISCOVERY',
      status: 'RUNNING',
      attempts: 1,
      startedAt: new Date(),
      tokenUsage: {
        searchConfig,
        discoveryProgress: {
          mode: isAllBusinessTypes ? 'ALL_BUSINESS_TYPES' : 'SINGLE_CATEGORY',
          completedCategories: 0,
          totalCategories: categories.length,
          currentCategory: categories[0]?.label || searchJob.category,
          apiRequestsCount: 0,
          uniqueBusinessesFound: 0,
          excludedAreaMismatches: 0,
          excludedWebsiteFilter: 0,
          categoryResults: [],
        },
      },
    },
  });

  try {
    const updateProgress = async (progressSnapshot) => {
      if (typeof prisma.workflowExecution?.update !== 'function') return;
      try {
        await prisma.workflowExecution.update({
          where: { id: executionLog.id },
          data: {
            tokenUsage: {
              searchConfig,
              discoveryProgress: {
                mode: isAllBusinessTypes ? 'ALL_BUSINESS_TYPES' : 'SINGLE_CATEGORY',
                ...progressSnapshot,
              },
            },
          },
        });
      } catch {
        // Non-fatal progress telemetry update
      }
    };

    const checkCancelled = async () => {
      if (typeof prisma.searchJob?.findUnique !== 'function') return false;
      const fresh = await prisma.searchJob.findUnique({
        where: { id: searchJob.id },
      });
      return Boolean(fresh && fresh.errorMessage === 'Cancelled by user');
    };

    let places = [];
    let discoveryStats = null;

    if (typeof mapsService.searchBusinessesForDiscovery === 'function') {
      const discoveryResult = await mapsService.searchBusinessesForDiscovery({
        categories,
        location: searchJob.location,
        city: searchConfig.city,
        area: searchConfig.area,
        maxBusinesses: searchJob.maxBusinesses,
        hasWebsite: searchConfig.hasWebsite || 'all',
        shouldStop: checkCancelled,
        onProgress: updateProgress,
      });
      places = discoveryResult.places || [];
      discoveryStats = discoveryResult.stats || null;
    } else {
      // Fallback for unit-test mocks that only implement searchBusinesses
      const rawPlaces = await mapsService.searchBusinesses({
        category: searchJob.category,
        location: searchJob.location,
        maxBusinesses: searchJob.maxBusinesses,
      });
      places = (rawPlaces || []).filter((p) =>
        matchesSelectedArea(p, { city: searchConfig.city, area: searchConfig.area }).matches
      );
      discoveryStats = {
        completedCategories: 1,
        totalCategories: 1,
        apiRequestsCount: 1,
        uniqueBusinessesFound: places.length,
        excludedAreaMismatches: Math.max(0, (rawPlaces || []).length - places.length),
        excludedWebsiteFilter: 0,
        cancelled: false,
        categoryResults: [],
      };
    }

    const collectionQueue = getQueue(defaultQueues.QUEUE_NAMES.DATA_COLLECTION);
    const savedBusinesses = [];
    let failedEnqueueCount = 0;

    for (const place of places) {
      try {
        const existingBusiness = await prisma.business.findFirst({
          where: { userId, googlePlaceId: place.place_id },
          select: { id: true, processingStatus: true },
        });
        const shouldResetStatus =
          !existingBusiness || existingBusiness.processingStatus === 'FAILED';

        const structured =
          place.structuredAddress ||
          extractStructuredAddress(place.address_components, place.formatted_address);
        const phoneCheck = normalizePhoneNumber(
          place.international_phone_number || place.formatted_phone_number || null
        );
        const websiteCheck = normalizeWebsiteUrl(place.website || null);
        const businessCategory = place.matchedCategory || searchJob.category;

        const locationCoords =
          typeof place.latitude === 'number' && typeof place.longitude === 'number'
            ? { latitude: place.latitude, longitude: place.longitude }
            : null;

        const verifiedData = {
          googlePlaceId: place.place_id,
          name: place.name || 'Unnamed Business',
          category: businessCategory,
          ...(place.matchedCategory ? { matchedCategory: place.matchedCategory } : {}),
          ...(Array.isArray(place.types) && place.types.length > 0 ? { types: place.types } : {}),
          ...(place.formatted_address ? { address: place.formatted_address } : {}),
          ...(structured.areaVerified && structured.area ? { area: structured.area } : {}),
          ...(structured.cityVerified && structured.city ? { city: structured.city } : {}),
          ...(structured.state ? { state: structured.state } : {}),
          ...(structured.pincode ? { pincode: structured.pincode } : {}),
          ...(phoneCheck.isValid ? { phone: phoneCheck.normalizedPhone } : {}),
          ...(websiteCheck.isValid ? { websiteUrl: websiteCheck.normalizedUrl } : {}),
          ...(place.google_maps_url ? { googleMapsUrl: place.google_maps_url } : {}),
          ...(place.business_status ? { businessStatus: place.business_status } : {}),
          ...(locationCoords ? { location: locationCoords } : {}),
          rating: typeof place.rating === 'number' ? place.rating : null,
          reviewCount: typeof place.user_ratings_total === 'number' ? place.user_ratings_total : null,
        };

        const unverifiedData = {
          ...(!structured.areaVerified && structured.area ? { inferredArea: structured.area } : {}),
          ...(!structured.cityVerified && structured.city ? { city: structured.city } : {}),
        };

        const missingFields = [];
        if (!place.formatted_address) missingFields.push('address');
        if (!phoneCheck.isValid) missingFields.push('phone');
        if (!websiteCheck.isValid) missingFields.push('websiteUrl');
        if (!place.opening_hours) missingFields.push('openingHours');

        const business = await prisma.business.upsert({
          where: {
            userId_googlePlaceId: {
              userId,
              googlePlaceId: place.place_id,
            },
          },
          update: {
            searchJobId: searchJob.id,
            name: place.name || 'Unnamed Business',
            category: businessCategory,
            address: place.formatted_address || null,
            city: structured.city,
            phone: phoneCheck.normalizedPhone,
            websiteUrl: websiteCheck.normalizedUrl,
            rating: typeof place.rating === 'number' ? place.rating : null,
            reviewCount:
              typeof place.user_ratings_total === 'number' ? place.user_ratings_total : null,
            verifiedData,
            unverifiedData,
            ...(shouldResetStatus ? { processingStatus: 'DISCOVERED', lastError: null } : {}),
          },
          create: {
            userId,
            searchJobId: searchJob.id,
            googlePlaceId: place.place_id,
            name: place.name || 'Unnamed Business',
            category: businessCategory,
            address: place.formatted_address || null,
            city: structured.city,
            phone: phoneCheck.normalizedPhone,
            websiteUrl: websiteCheck.normalizedUrl,
            rating: typeof place.rating === 'number' ? place.rating : null,
            reviewCount:
              typeof place.user_ratings_total === 'number' ? place.user_ratings_total : null,
            verifiedData,
            unverifiedData,
            missingFields,
            dataStatus: 'PARTIAL',
            processingStatus: 'DISCOVERED',
          },
        });

        savedBusinesses.push(business);

        const job = await collectionQueue.add(
          'collect-business-data',
          {
            businessId: business.id,
            searchJobId: searchJob.id,
            userId,
          },
          { jobId: `collect_${searchJob.id}_${business.id}` }
        );

        await prisma.workflowExecution.create({
          data: {
            userId,
            searchJobId: searchJob.id,
            businessId: business.id,
            stage: 'DATA_COLLECTION',
            bullJobId: String(job.id || ''),
            status: 'QUEUED',
          },
        });
      } catch (perBusinessError) {
        failedEnqueueCount += 1;
        logger.error('Failed to save or enqueue discovered business', {
          searchJobId: searchJob.id,
          placeId: place?.place_id,
          error: perBusinessError.message,
        });
      }
    }

    await prisma.workflowExecution.update({
      where: { id: executionLog.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        tokenUsage: {
          searchConfig,
          discoveryProgress: {
            mode: isAllBusinessTypes ? 'ALL_BUSINESS_TYPES' : 'SINGLE_CATEGORY',
            ...(discoveryStats || {}),
            uniqueBusinessesFound: savedBusinesses.length,
          },
        },
      },
    });

    const wasCancelled = Boolean(discoveryStats?.cancelled);
    const isDoneImmediately = savedBusinesses.length === 0;
    const updatedJob = await prisma.searchJob.update({
      where: { id: searchJob.id },
      data: {
        discoveredCount: savedBusinesses.length,
        failedCount: failedEnqueueCount,
        status: wasCancelled
          ? savedBusinesses.length > 0
            ? 'PARTIAL'
            : 'FAILED'
          : isDoneImmediately
            ? 'COMPLETED'
            : 'PROCESSING',
        ...(wasCancelled ? { errorMessage: 'Cancelled by user' } : {}),
        ...(isDoneImmediately || wasCancelled ? { completedAt: new Date() } : {}),
      },
    });

    return {
      searchJob: updatedJob,
      discoveredCount: savedBusinesses.length,
      failedCount: failedEnqueueCount,
      discoveryStats,
    };
  } catch (error) {
    await prisma.workflowExecution.update({
      where: { id: executionLog.id },
      data: {
        status: 'FAILED',
        errorMessage: error.message,
        completedAt: new Date(),
      },
    });

    await prisma.searchJob.update({
      where: { id: searchJob.id },
      data: {
        status: 'FAILED',
        errorMessage: error.message,
        completedAt: new Date(),
      },
    });

    throw error;
  }
}

module.exports = { runBusinessDiscovery };
