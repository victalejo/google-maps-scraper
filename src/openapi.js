/**
 * Especificación OpenAPI 3.0 de la API (servida en /docs con Swagger UI)
 */

const jobSchema = {
  type: 'object',
  properties: {
    jobId: { type: 'string', example: 'job_1732480000000_ab12cd34' },
    status: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed'] },
    url: { type: 'string' },
    options: { $ref: '#/components/schemas/ScrapeOptions' },
    createdAt: { type: 'string', format: 'date-time' },
    startedAt: { type: 'string', format: 'date-time', nullable: true },
    completedAt: { type: 'string', format: 'date-time', nullable: true },
    progress: {
      type: 'object',
      properties: {
        current: { type: 'number' },
        total: { type: 'number' },
        percentage: { type: 'number' },
        message: { type: 'string' },
      },
    },
    result: { type: 'object', nullable: true, description: 'Reseñas y estadísticas (solo si completed)' },
    error: { type: 'string', nullable: true },
  },
};

const scrapeOptions = {
  type: 'object',
  properties: {
    maxScrolls: { type: 'number', default: 20 },
    headless: { type: 'boolean', default: true },
    scrollDelay: { type: 'number', default: 2000, description: 'ms entre scrolls' },
    waitAfterSort: { type: 'number', default: 3000, description: 'ms de espera tras ordenar' },
    reviewsLimit: { type: 'number', nullable: true, default: null },
    timeout: { type: 'number', default: 60000, description: 'ms máximos de scraping activo' },
  },
};

const errorResponse = {
  description: 'Error',
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: { success: { type: 'boolean', example: false }, error: { type: 'string' } },
      },
    },
  },
};

const json = (schema) => ({ content: { 'application/json': { schema } } });

module.exports = {
  openapi: '3.0.0',
  info: {
    title: 'Google Maps Scraper API',
    version: '2.1.0',
    description:
      'API REST para extraer reseñas de Google Maps mediante network interception (Puppeteer + CDP). ' +
      'El scraping es asíncrono: POST /api/scrape devuelve un jobId y luego se consulta GET /api/jobs/{jobId}.',
    license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
  },
  servers: [{ url: '/', description: 'Servidor actual' }],
  tags: [
    { name: 'Scraping', description: 'Crear jobs de scraping' },
    { name: 'Jobs', description: 'Consultar y gestionar jobs' },
    { name: 'Cola', description: 'Estado y control de la cola' },
    { name: 'Sistema', description: 'Salud y configuración' },
  ],
  components: {
    schemas: {
      ScrapeOptions: scrapeOptions,
      ScrapeRequest: {
        allOf: [
          {
            type: 'object',
            required: ['url'],
            properties: {
              url: { type: 'string', example: 'https://www.google.com/maps/place/...' },
            },
          },
          { $ref: '#/components/schemas/ScrapeOptions' },
        ],
      },
      Job: jobSchema,
      JobStats: {
        type: 'object',
        properties: {
          total: { type: 'number' },
          pending: { type: 'number' },
          processing: { type: 'number' },
          completed: { type: 'number' },
          failed: { type: 'number' },
        },
      },
      QueueInfo: {
        type: 'object',
        properties: {
          activeJobs: { type: 'number' },
          queuedJobs: { type: 'number' },
          totalJobs: { type: 'number' },
          maxConcurrency: { type: 'number' },
          isIdle: { type: 'boolean' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Sistema'],
        summary: 'Health check',
        responses: { 200: { description: 'OK' } },
      },
    },
    '/api/scrape': {
      post: {
        tags: ['Scraping'],
        summary: 'Crear job de scraping (asíncrono)',
        requestBody: { required: true, ...json({ $ref: '#/components/schemas/ScrapeRequest' }) },
        responses: {
          202: {
            description: 'Job creado',
            ...json({
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                job: { $ref: '#/components/schemas/Job' },
                links: { type: 'object' },
              },
            }),
          },
          400: errorResponse,
        },
      },
    },
    '/api/scrape/stats': {
      post: {
        tags: ['Scraping'],
        summary: 'Obtener solo estadísticas (bloqueante, legacy)',
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['url'],
            properties: { url: { type: 'string' }, maxScrolls: { type: 'number' }, headless: { type: 'boolean' } },
          }),
        },
        responses: { 200: { description: 'Estadísticas' }, 400: errorResponse, 500: errorResponse },
      },
    },
    '/api/jobs': {
      get: {
        tags: ['Jobs'],
        summary: 'Listar jobs',
        parameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed'] },
          },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1 } },
        ],
        responses: {
          200: {
            description: 'Lista de jobs',
            ...json({
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                stats: { $ref: '#/components/schemas/JobStats' },
                jobs: { type: 'array', items: { $ref: '#/components/schemas/Job' } },
              },
            }),
          },
        },
      },
      delete: {
        tags: ['Jobs'],
        summary: 'Limpiar jobs completados/fallidos',
        responses: { 200: { description: 'Jobs limpiados' } },
      },
    },
    '/api/jobs/errors': {
      get: {
        tags: ['Jobs'],
        summary: 'Listar jobs que terminaron con error',
        responses: {
          200: {
            description: 'Jobs con error',
            ...json({
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                count: { type: 'number' },
                jobs: { type: 'array', items: { $ref: '#/components/schemas/Job' } },
              },
            }),
          },
        },
      },
    },
    '/api/jobs/{jobId}': {
      parameters: [{ name: 'jobId', in: 'path', required: true, schema: { type: 'string' } }],
      get: {
        tags: ['Jobs'],
        summary: 'Estado y resultado de un job',
        responses: {
          200: {
            description: 'Job',
            ...json({
              type: 'object',
              properties: { success: { type: 'boolean' }, job: { $ref: '#/components/schemas/Job' } },
            }),
          },
          404: errorResponse,
        },
      },
      delete: {
        tags: ['Jobs'],
        summary: 'Cancelar un job pendiente o en proceso',
        responses: { 200: { description: 'Cancelado' }, 400: errorResponse },
      },
    },
    '/api/queue/info': {
      get: {
        tags: ['Cola'],
        summary: 'Estado de la cola',
        responses: {
          200: {
            description: 'Información de la cola',
            ...json({
              allOf: [
                { $ref: '#/components/schemas/QueueInfo' },
                { type: 'object', properties: { success: { type: 'boolean' }, message: { type: 'string' } } },
              ],
            }),
          },
        },
      },
    },
    '/api/queue/clear': {
      delete: {
        tags: ['Cola'],
        summary: 'Vaciar la cola (cancela los jobs pendientes; los activos siguen)',
        responses: {
          200: {
            description: 'Cola vaciada',
            ...json({
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                jobsCleared: { type: 'number' },
                activeJobsNotAffected: { type: 'number' },
                queueInfo: { $ref: '#/components/schemas/QueueInfo' },
              },
            }),
          },
        },
      },
    },
    '/api/config': {
      get: {
        tags: ['Sistema'],
        summary: 'Configuración actual',
        responses: { 200: { description: 'Configuración' } },
      },
      put: {
        tags: ['Sistema'],
        summary: 'Actualizar configuración',
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            properties: { maxConcurrentJobs: { type: 'number', minimum: 1, maximum: 10 } },
          }),
        },
        responses: { 200: { description: 'Actualizada' }, 400: errorResponse },
      },
    },
  },
};
