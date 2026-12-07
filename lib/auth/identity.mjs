import { z } from 'zod';

export const adminEmail = z.string().trim().email().max(254).toLowerCase();
