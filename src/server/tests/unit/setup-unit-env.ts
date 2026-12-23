// Isolated unit test environment — never connects to PostgreSQL or live Gemini API.
process.env.NODE_ENV = 'test';
process.env.PORT = '4000';
process.env.DATABASE_URL = 'postgresql://unit_mock:unit_mock@localhost:5432/pollaris_unit_mock';
process.env.JWT_SECRET = 'pollaris-unit-test-secret-key-with-at-least-32-chars';
process.env.CORS_ORIGIN = 'http://localhost:3000';
process.env.GEMINI_API_KEY = 'unit-test-gemini-api-key';
process.env.GEMINI_MODEL = 'gemini-1.5-flash';
