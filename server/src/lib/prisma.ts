import { PrismaClient } from '@prisma/client';

// Single shared client (and connection pool) per process.
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});
