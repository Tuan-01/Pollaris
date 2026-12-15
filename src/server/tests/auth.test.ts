import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp();

async function resetAuthTables() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE users RESTART IDENTITY CASCADE');
}

function validRegisterBody(overrides: Record<string, unknown> = {}) {
  return {
    username: 'alice_dev',
    email: 'alice@example.com',
    password: 'Password123',
    displayName: 'Alice Nguyen',
    ...overrides,
  };
}

async function registerUser(overrides: Record<string, unknown> = {}) {
  const res = await request(app).post('/api/auth/register').send(validRegisterBody(overrides));
  if (res.status !== 201) {
    throw new Error(`registerUser failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.data as {
    token: string;
    user: {
      id: string;
      username: string;
      email: string;
      displayName: string | null;
      bio: string | null;
      avatarUrl: string | null;
      role: 'USER' | 'ADMIN';
      createdAt: string;
    };
  };
}

beforeEach(resetAuthTables);
afterAll(() => prisma.$disconnect());

describe('POST /api/auth/register', () => {
  it('registers a new user (201), returns a valid JWT usable for /me, and omits passwordHash', async () => {
    const res = await request(app).post('/api/auth/register').send(validRegisterBody());

    expect(res.status).toBe(201);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user).toMatchObject({
      username: 'alice_dev',
      email: 'alice@example.com',
      displayName: 'Alice Nguyen',
      bio: null,
      avatarUrl: null,
      role: 'USER',
    });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(typeof res.body.data.user.id).toBe('string');
    expect(typeof res.body.data.user.createdAt).toBe('string');

    // Returned JWT must work with GET /api/auth/me
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res.body.data.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.id).toBe(res.body.data.user.id);
    expect(meRes.body.data).not.toHaveProperty('passwordHash');
  });

  it('normalizes email to lowercase and treats empty displayName as null', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(validRegisterBody({ email: '  ALICE@Example.COM ', displayName: '   ' }));

    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('alice@example.com');
    expect(res.body.data.user.displayName).toBeNull();
  });

  it('returns 409 when registering with a duplicate email', async () => {
    await registerUser();
    const res = await request(app)
      .post('/api/auth/register')
      .send(validRegisterBody({ username: 'alice_other', email: 'ALICE@example.com' }));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_EXISTS');
  });

  it('returns 409 when registering with a duplicate username', async () => {
    await registerUser();
    const res = await request(app)
      .post('/api/auth/register')
      .send(validRegisterBody({ username: 'ALICE_DEV', email: 'other@example.com' }));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_EXISTS');
  });

  it.each([
    ['password too short', { password: 'Pass1' }],
    ['password without digit', { password: 'PasswordOnly' }],
    ['password without letter', { password: '12345678' }],
    ['username too short', { username: 'ab' }],
    ['username with invalid chars', { username: 'alice-dev!' }],
    ['invalid email', { email: 'not-an-email' }],
  ])('returns 400 VALIDATION_ERROR for %s', async (_label, overrides) => {
    const res = await request(app).post('/api/auth/register').send(validRegisterBody(overrides));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials (200) and omits passwordHash', async () => {
    await registerUser();

    const res = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '198.51.100.10')
      .send({ email: 'ALICE@example.com', password: 'Password123' });

    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user).toMatchObject({
      username: 'alice_dev',
      email: 'alice@example.com',
      role: 'USER',
    });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('returns the same 401 INVALID_CREDENTIALS for wrong email and wrong password', async () => {
    await registerUser();

    const wrongEmail = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '198.51.100.11')
      .send({ email: 'nobody@example.com', password: 'Password123' });

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '198.51.100.12')
      .send({ email: 'alice@example.com', password: 'WrongPassword1' });

    expect(wrongEmail.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongEmail.body.error.message).toBe(wrongPassword.body.error.message);
  });
});

describe('GET /api/auth/me', () => {
  it('returns 401 when missing Authorization header', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 200 with user profile and no passwordHash when authenticated', async () => {
    const { token, user } = await registerUser();

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: user.id,
      username: 'alice_dev',
      email: 'alice@example.com',
      displayName: 'Alice Nguyen',
    });
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });
});

describe('PATCH /api/auth/me', () => {
  it('updates displayName, bio, and avatarUrl (200)', async () => {
    const { token } = await registerUser();

    const res = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        displayName: 'Alice Updated',
        bio: 'Software engineering student',
        avatarUrl: 'https://example.com/avatar.png',
      });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      displayName: 'Alice Updated',
      bio: 'Software engineering student',
      avatarUrl: 'https://example.com/avatar.png',
    });
    expect(res.body.data).not.toHaveProperty('passwordHash');

    // Empty string clears avatarUrl to null
    const cleared = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl: '' });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.avatarUrl).toBeNull();
  });

  it.each([
    ['plain text', 'not-a-url'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['ftp scheme', 'ftp://example.com/avatar.png'],
  ])('returns 400 VALIDATION_ERROR for invalid avatarUrl (%s)', async (_label, avatarUrl) => {
    const { token } = await registerUser();

    const res = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PUT /api/auth/password', () => {
  it('rejects wrong currentPassword with 401 INVALID_CREDENTIALS', async () => {
    const { token } = await registerUser();

    const res = await request(app)
      .put('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'WrongPassword1', newPassword: 'NewPassword456' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('changes password (204) so login works with newPassword and rejects old password', async () => {
    const { token } = await registerUser();

    const res = await request(app)
      .put('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'Password123', newPassword: 'NewPassword456' });

    expect(res.status).toBe(204);
    expect(res.text).toBe('');

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '198.51.100.20')
      .send({ email: 'alice@example.com', password: 'Password123' });
    expect(oldLogin.status).toBe(401);
    expect(oldLogin.body.error.code).toBe('INVALID_CREDENTIALS');

    const newLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '198.51.100.21')
      .send({ email: 'alice@example.com', password: 'NewPassword456' });
    expect(newLogin.status).toBe(200);
    expect(typeof newLogin.body.data.token).toBe('string');
  });
});

describe('POST /api/auth/login rate limiting', () => {
  it('allows 5 failed attempts per minute per IP and returns 429 TOO_MANY_REQUESTS on the 6th', async () => {
    await registerUser();
    const simulatedIp = '203.0.113.99';

    for (let i = 0; i < 5; i++) {
      const attempt = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', simulatedIp)
        .send({ email: 'alice@example.com', password: 'WrongPassword1' });
      expect(attempt.status).toBe(401);
      expect(attempt.body.error.code).toBe('INVALID_CREDENTIALS');
    }

    const sixth = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', simulatedIp)
      .send({ email: 'alice@example.com', password: 'WrongPassword1' });

    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many login attempts, please try again later.',
      },
    });
  });
});
