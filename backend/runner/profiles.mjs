import { z } from 'zod';

// The bundled service and user-supplied endpoints share the same load limits.
export const targets = [
  {
    id: 'catalog',
    path: '/catalog',
    name: 'Product catalog',
    description: 'Fast responses with a brief delay every fifth request.',
  },
  {
    id: 'orders',
    path: '/orders',
    name: 'Order lookup',
    description: 'Slower reads. Every seventh response returns HTTP 503.',
  },
  {
    id: 'shipping',
    path: '/shipping',
    name: 'Shipping estimate',
    description: 'Every fourth request exceeds the one-second timeout.',
  },
];

const settings = {
  users: z.int().min(1).max(2),
  duration: z.union([z.literal(5), z.literal(10)]),
  pattern: z.enum(['ramp', 'spike']),
  limits: z
    .object({ p95: z.int().min(1).max(10000), errorRate: z.number().min(0).max(100) })
    .strict()
    .optional(),
  maxRps: z.int().min(1).max(5),
};
const profiles = z.discriminatedUnion('target', [
  z.strictObject({ ...settings, target: z.enum(targets.map((t) => t.id)) }),
  z.strictObject({
    ...settings,
    target: z.literal('custom'),
    url: z.string().trim().min(1).max(1024),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).optional(),
    template: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,48}$/)
      .optional(),
    confirmedWrite: z.literal(true).optional(),
    authorized: z.literal(true),
  }),
]);

export const profileSchema = profiles.refine(
  (p) => !p.method || p.method === 'GET' || (p.template && p.confirmedWrite)
);
export const timeoutMs = 1000;
export const windowMs = 500;
