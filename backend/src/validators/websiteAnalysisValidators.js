const { z } = require('zod');

const analyzeWebsiteSchema = z.object({
  businessId: z.string().trim().min(1, 'businessId is required'),
  useAi: z.boolean().optional().default(true),
  checkBrokenLinks: z.boolean().optional().default(true),
  async: z.boolean().optional().default(false),
});

module.exports = {
  analyzeWebsiteSchema,
};
