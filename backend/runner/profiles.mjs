import { z } from 'zod';

// Only these routes exist on the bundled HTTP service. No remote addresses.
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

export const profileSchema = z
  .object({
    target: z.enum(targets.map((target) => target.id)),
    users: z.int().min(1).max(2),
    duration: z.union([z.literal(5), z.literal(10)]),
    pattern: z.enum(['ramp', 'spike']),
    maxRps: z.int().min(1).max(5),
  })
  .strict();

export const timeoutMs = 1000;
export const windowMs = 500;
