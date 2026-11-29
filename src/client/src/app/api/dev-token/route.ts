import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { SEEDED_USERS } from '@/types/poll';

const DEV_JWT_SECRET =
  process.env.JWT_SECRET || 'change-me-to-a-long-random-string-at-least-32-chars';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { userId?: string };
    const user = SEEDED_USERS.find((u) => u.id === body.userId);
    if (!user) {
      return NextResponse.json(
        { error: { code: 'INVALID_USER', message: 'Unknown seeded demo user' } },
        { status: 400 },
      );
    }

    const token = jwt.sign({ sub: user.id, role: user.role }, DEV_JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '24h',
    });

    return NextResponse.json({ token, user });
  } catch {
    return NextResponse.json(
      { error: { code: 'TOKEN_ERROR', message: 'Failed to generate dev token' } },
      { status: 500 },
    );
  }
}
