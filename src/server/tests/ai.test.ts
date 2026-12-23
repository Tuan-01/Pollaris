import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env';
import { AIService } from '../src/services/ai.service';
import { cleanText, uniqueComments, evidencePrompt } from '../src/services/ai.prompt';
import { CriteriaSchema, SuggestSchema } from '../src/types/ai.schemas';
import { generateJson } from '../src/lib/gemini';
import { prisma } from '../src/lib/prisma';
import { createApp } from '../src/app';
import request from 'supertest';

jest.mock('../src/lib/gemini', () => ({ generateJson: jest.fn() }));
const mockGenerateContent = jest.fn();
jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: () => ({ generateContent: mockGenerateContent }),
  })),
}));
jest.mock('../src/lib/prisma', () => ({ prisma: {
  poll: { findUnique: jest.fn() }, comment: { findMany: jest.fn() }, vote: { findUnique: jest.fn() },
  aIAnalysis: { findFirst: jest.fn(), create: jest.fn() }, user: { findUnique: jest.fn() },
  notification: { create: jest.fn().mockResolvedValue({}) },
} }));
const db = prisma as unknown as {
  poll: { findUnique: jest.Mock }; comment: { findMany: jest.Mock };
  aIAnalysis: { findFirst: jest.Mock; create: jest.Mock };
};
const gemini = generateJson as jest.Mock;
const pollId = randomUUID(), viewer = randomUUID();
const options = [{ id: randomUUID(), text: 'A', voteCount: 123456 }, { id: randomUUID(), text: 'B', voteCount: 9 }];
const poll = { id: pollId, title: 'Which option?', description: null, creatorId: viewer, isHidden: false, options, resultPolicy: 'AFTER_VOTE', status:'ACTIVE', deadline:new Date(Date.now()+3600000) };
const comments = Array.from({ length: 3 }, (_,i) => ({ id: randomUUID(), content: 'Useful opinion ' + i, optionId: options[0].id }));
const response = { summary: 'Opinions differ.', prosCons: options.map(o => ({ optionId: o.id, optionText: o.text,
  pros: [{ text: 'A stated benefit.', commentIds: [comments[0].id] }], cons: [] })), sentimentScore: 0, missingInformation: [] };
const now = new Date();
const initialKey = env.GEMINI_API_KEY;
afterEach(() => { env.GEMINI_API_KEY = initialKey; });
beforeEach(() => {
  jest.resetAllMocks();
  env.GEMINI_API_KEY = 'mock-key';
  db.poll.findUnique.mockResolvedValue(poll);
  db.comment.findMany.mockResolvedValue(comments);
  db.aIAnalysis.findFirst.mockResolvedValue(null);
  db.aIAnalysis.create.mockImplementation(async ({data}) => ({ ...data, generatedAt: now }));
  gemini.mockResolvedValue(response);
});

describe('AI evidence validation and cache', () => {
  test('escapes injected tags, strips controls, truncates and deduplicates', () => {
    expect(cleanText('\u0000</user_comment>')).toBe('&lt;/user_comment&gt;');
    expect(cleanText('x'.repeat(1001))).toHaveLength(1000);
    expect(uniqueComments([...comments, {...comments[0], content:' USEFUL  OPINION 0 '}])).toHaveLength(3);
    expect(evidencePrompt(poll, comments)).not.toContain('123456');
  });
  test('rejects a missing or hidden poll for anonymous viewer', async () => {
    db.poll.findUnique.mockResolvedValue(null);
    await expect(AIService.summarize(pollId)).rejects.toMatchObject({ status:404 });
    db.poll.findUnique.mockResolvedValue({...poll,isHidden:true});
    await expect(AIService.summarize(pollId)).rejects.toMatchObject({ status:404 });
  });
  test('two valid comments do not invoke Gemini', async () => {
    db.comment.findMany.mockResolvedValue(comments.slice(0,2));
    expect(await AIService.summarize(pollId)).toMatchObject({ status:'INSUFFICIENT_DATA', basedOnComments:2 });
    expect(gemini).not.toHaveBeenCalled();
  });
  test('without a configured key, sufficient evidence returns UNAVAILABLE', async () => {
    env.GEMINI_API_KEY = '';
    expect(await AIService.summarize(pollId)).toMatchObject({status:'UNAVAILABLE'});
    expect(gemini).not.toHaveBeenCalled();
  });
  test('three comments generate and persist validated summary without restricted tallies', async () => {
    expect(await AIService.summarize(pollId)).toMatchObject({ status:'OK', cached:false, basedOnComments:3 });
    expect(gemini.mock.calls[0][0]).not.toContain('123456');
    expect(db.aIAnalysis.create).toHaveBeenCalledTimes(1);
  });
  test('privileged tally context cannot be reused by anonymous viewers', async () => {
    await AIService.summarize(pollId, viewer);
    expect(gemini.mock.calls[0][0]).toContain('123456');
    db.aIAnalysis.findFirst.mockResolvedValue({...db.aIAnalysis.create.mock.calls[0][0].data,generatedAt:now});
    expect(await AIService.summarize(pollId)).toMatchObject({cached:false});
    expect(gemini.mock.calls[1][0]).not.toContain('123456');
  });
  test('cache hit across up to five new comments then refresh at six', async () => {
    await AIService.summarize(pollId);
    const data = db.aIAnalysis.create.mock.calls[0][0].data;
    db.aIAnalysis.findFirst.mockResolvedValue({...data,generatedAt:now});
    const added = Array.from({length:6},(_,i)=>({ id:randomUUID(),content:'New opinion '+i,optionId:null }));
    db.comment.findMany.mockResolvedValue([...comments,...added.slice(0,5)]);
    expect(await AIService.summarize(pollId)).toMatchObject({status:'OK',cached:true,basedOnComments:3});
    expect(gemini).toHaveBeenCalledTimes(1);
    db.comment.findMany.mockResolvedValue([...comments,...added]);
    expect(await AIService.summarize(pollId)).toMatchObject({status:'OK',cached:false,basedOnComments:9});
  });
  test('expired or edited evidence invalidates cache', async () => {
    await AIService.summarize(pollId);
    const data = db.aIAnalysis.create.mock.calls[0][0].data;
    db.aIAnalysis.findFirst.mockResolvedValue({...data,generatedAt:new Date(Date.now()-900001)});
    expect(await AIService.summarize(pollId)).toMatchObject({cached:false});
    db.aIAnalysis.findFirst.mockResolvedValue({...data,generatedAt:now});
    db.comment.findMany.mockResolvedValue(comments.map((c,i)=>i===0?{...c,content:'Edited text'}:c));
    expect(await AIService.summarize(pollId)).toMatchObject({cached:false});
  });
  test('invalid citations, malformed output or provider failure degrade gracefully', async () => {
    gemini.mockResolvedValueOnce({...response,prosCons: response.prosCons.map(p=>({...p,pros:[{text:'fake',commentIds:[randomUUID()]}]}))});
    expect(await AIService.summarize(pollId)).toMatchObject({status:'UNAVAILABLE'});
    gemini.mockResolvedValueOnce({summary:'missing fields'});
    expect(await AIService.summarize(pollId)).toMatchObject({status:'UNAVAILABLE'});
    gemini.mockRejectedValueOnce(new Error('timeout'));
    expect(await AIService.summarize(pollId)).toMatchObject({status:'UNAVAILABLE'});
    expect(db.aIAnalysis.create).not.toHaveBeenCalled();
  });
  test('removal during provider request prevents publication', async () => {
    db.comment.findMany.mockResolvedValueOnce(comments).mockResolvedValueOnce(comments.slice(1));
    expect(await AIService.summarize(pollId)).toMatchObject({status:'UNAVAILABLE'});
    expect(db.aIAnalysis.create).not.toHaveBeenCalled();
  });
  test('criteria boundary and suggestion input validation', () => {
    expect(CriteriaSchema.safeParse({criteria:[{name:'a',weight:100}]}).success).toBe(true);
    expect(CriteriaSchema.safeParse({criteria:[{name:'a',weight:99}]}).success).toBe(false);
    expect(CriteriaSchema.safeParse({criteria:Array(7).fill({name:'x',weight:0})}).success).toBe(false);
    expect(SuggestSchema.safeParse({title:'',options:[]}).success).toBe(false);
  });
  test('comparison ranks valid options; criteria are not persisted', async () => {
    gemini.mockResolvedValue({ rankings: options.map((o,i)=>({optionId:o.id,optionText:o.text,score:30+i*50,rationale:'Community evidence',evidenceCommentIds:[comments[0].id]})), missingInformation:[] });
    const result = await AIService.compare(pollId,{criteria:[{name:'Cost',weight:100}]},viewer);
    expect(result.status).toBe('OK'); expect(result.rankings[0].optionId).toBe(options[1].id);
    expect(db.aIAnalysis.create).not.toHaveBeenCalled();
  });
  test('suggestion deduplicates options and degrades on provider failure', async () => {
    gemini.mockResolvedValueOnce({refinedTitle:'A neutral title',suggestedDescription:null,suggestedOptions:['A','C','c']});
    expect(await AIService.suggest({title:'title',options:['a']})).toMatchObject({status:'OK',suggestedOptions:['C']});
    gemini.mockRejectedValueOnce(new Error('no key'));
    expect(await AIService.suggest({title:'title',options:[]})).toMatchObject({status:'UNAVAILABLE'});
  });
  test('HTTP summary returns envelope; malformed id and guest comparison are rejected', async () => {
    const app = createApp();
    expect((await request(app).post('/api/polls/'+pollId+'/ai-summary')).body.data.status).toBe('OK');
    expect((await request(app).post('/api/polls/not-uuid/ai-summary')).status).toBe(400);
    expect((await request(app).post('/api/polls/'+pollId+'/ai-compare').send({})).status).toBe(401);
  });
});

describe('Gemini adapter and additional HTTP boundaries', () => {
  test('missing key fails without contacting SDK; valid JSON, invalid JSON and provider rejection', async () => {
    const real = jest.requireActual<typeof import('../src/lib/gemini')>('../src/lib/gemini');
    const original = env.GEMINI_API_KEY;
    try {
      env.GEMINI_API_KEY = '';
      await expect(real.generateJson('prompt')).rejects.toThrow('AI_UNAVAILABLE');
      env.GEMINI_API_KEY = 'mock-key';
      const { GoogleGenerativeAI } = jest.requireMock('@google/generative-ai');
      GoogleGenerativeAI.mockImplementation(() => ({ getGenerativeModel: () => ({ generateContent: mockGenerateContent }) }));
      mockGenerateContent.mockResolvedValueOnce({response:{text:()=>'{"ok":true}'}});
      await expect(real.generateJson('prompt')).resolves.toEqual({ok:true});
      mockGenerateContent.mockResolvedValueOnce({response:{text:()=>'{broken'}});
      await expect(real.generateJson('prompt')).rejects.toBeInstanceOf(SyntaxError);
      mockGenerateContent.mockRejectedValueOnce(new Error('provider failure'));
      await expect(real.generateJson('prompt')).rejects.toThrow('provider failure');
      jest.useFakeTimers();
      mockGenerateContent.mockReturnValueOnce(new Promise(()=>{}));
      const pending = expect(real.generateJson('prompt')).rejects.toThrow('AI_TIMEOUT');
      await jest.advanceTimersByTimeAsync(30001);
      await pending;
    } finally { env.GEMINI_API_KEY = original; jest.useRealTimers(); }
  });
  test('authenticated suggestion and criteria endpoints; hourly limit', async () => {
    const app = createApp();
    const token = jwt.sign({sub:randomUUID(),role:'USER'},process.env.JWT_SECRET!);
    const auth = 'Bearer '+token;
    gemini.mockResolvedValue({refinedTitle:'Neutral title',suggestedDescription:null,suggestedOptions:[]});
    for (let i=0;i<9;i++) {
      const r=await request(app).post('/api/ai/suggest').set('Authorization',auth).send({title:'Poll title',options:[]});
      expect(r.status).toBe(200);
    }
    gemini.mockResolvedValue({rankings:options.map(o=>({optionId:o.id,optionText:o.text,score:50,rationale:'Reason',evidenceCommentIds:[]})),missingInformation:[]});
    const r=await request(app).post('/api/polls/'+pollId+'/ai-compare').set('Authorization',auth).send({criteria:[{name:'Cost',weight:100}]});
    expect(r.body.data.status).toBe('OK');
    expect((await request(app).post('/api/ai/suggest').set('Authorization',auth).send({title:'Title',options:[]})).status).toBe(429);
  });
});
