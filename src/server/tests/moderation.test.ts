import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { prisma } from '../src/lib/prisma';
import { ModerationService } from '../src/services/moderation.service';
import { NotificationService } from '../src/services/notification.service';
import { ReportSchema } from '../src/types/moderation.schemas';
import { createApp } from '../src/app';

jest.mock('../src/services/notification.service', () => ({ NotificationService: { notify: jest.fn() } }));
jest.mock('../src/lib/prisma', () => {
  const db = {
    user: { findUnique: jest.fn() },
    moderationReport: { findUnique: jest.fn(), create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
    poll: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), delete: jest.fn() },
    comment: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    aIAnalysis: { deleteMany: jest.fn() },
    $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation(fn => fn(db));
  return { prisma: db };
});
const db = prisma as unknown as {
  user: {findUnique:jest.Mock}; moderationReport: Record<string,jest.Mock>;
  poll:Record<string,jest.Mock>; comment:Record<string,jest.Mock>; aIAnalysis:Record<string,jest.Mock>; $transaction:jest.Mock;
};
const reporterId=randomUUID(), adminId=randomUUID(), targetId=randomUUID(), reportId=randomUUID();
const input = {targetType:'POLL' as const,targetId,reason:'SPAM' as const};
const report = { id:reportId, ...input, status:'PENDING', reporterId };
beforeEach(()=>{
  jest.resetAllMocks();
  db.$transaction.mockImplementation(fn=>fn(db));
  db.user.findUnique.mockResolvedValue({role:'ADMIN'});
  db.moderationReport.findUnique.mockResolvedValue(report);
  db.moderationReport.findMany.mockResolvedValue([{reporterId}]);
  db.moderationReport.updateMany.mockResolvedValue({count:1});
  db.moderationReport.create.mockResolvedValue(report);
  db.poll.findUnique.mockResolvedValue({isHidden:false});
  db.comment.findUnique.mockResolvedValue({isHidden:false,isDeleted:false,pollId:randomUUID(),poll:{isHidden:false}});
  db.moderationReport.count.mockResolvedValue(1);
});
describe('reporting and moderation',()=>{
  test('report succeeds without automatic content change',async()=>{
    db.moderationReport.findUnique.mockResolvedValue(null);
    expect(await ModerationService.report(reporterId,input)).toEqual(report);
    expect(db.poll.update).not.toHaveBeenCalled();
  });
  test('duplicate report and unique constraint return 409',async()=>{
    await expect(ModerationService.report(reporterId,input)).rejects.toMatchObject({code:'DUPLICATE_REPORT',status:409});
    db.moderationReport.findUnique.mockResolvedValue(null);
    db.moderationReport.create.mockRejectedValue({code:'P2002'});
    await expect(ModerationService.report(reporterId,input)).rejects.toMatchObject({code:'DUPLICATE_REPORT'});
  });
  test('invalid target and hidden parent poll return 404',async()=>{
    db.moderationReport.findUnique.mockResolvedValue(null);
    db.poll.findUnique.mockResolvedValue(null);
    await expect(ModerationService.report(reporterId,input)).rejects.toMatchObject({status:404});
    db.comment.findUnique.mockResolvedValue({isHidden:false,isDeleted:false,poll:{isHidden:true}});
    await expect(ModerationService.report(reporterId,{...input,targetType:'COMMENT'})).rejects.toMatchObject({status:404});
  });
  test('500-character details accepted; 501 rejected',()=>{
    expect(ReportSchema.safeParse({...input,details:'x'.repeat(500)}).success).toBe(true);
    expect(ReportSchema.safeParse({...input,details:'x'.repeat(501)}).success).toBe(false);
  });
  test('role is confirmed against database even with an administrator token',async()=>{
    db.user.findUnique.mockResolvedValue({role:'USER'});
    await expect(ModerationService.resolve(adminId,reportId,'HIDE')).rejects.toMatchObject({status:403});
    expect(db.moderationReport.updateMany).not.toHaveBeenCalled();
    await expect(ModerationService.stats(adminId)).rejects.toMatchObject({status:403});
  });
  test('dismiss closes all pending reports and notifies reporters without content change',async()=>{
    db.moderationReport.findMany.mockResolvedValue([{reporterId},{reporterId:randomUUID()}]);
    db.moderationReport.updateMany.mockResolvedValue({count:2});
    expect(await ModerationService.resolve(adminId,reportId,'DISMISS')).toEqual({resolvedCount:2,action:'DISMISS'});
    expect(db.moderationReport.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:{targetType:'POLL',targetId,status:'PENDING'},data:expect.objectContaining({status:'DISMISSED',resolvedById:adminId,action:'DISMISS'})}));
    expect(db.poll.update).not.toHaveBeenCalled();
    expect(NotificationService.notify).toHaveBeenCalledTimes(2);
  });
  test('hide poll; remove poll cascades through database',async()=>{
    await ModerationService.resolve(adminId,reportId,'HIDE');
    expect(db.poll.update).toHaveBeenCalledWith({where:{id:targetId},data:{isHidden:true}});
    await ModerationService.resolve(adminId,reportId,'REMOVE');
    expect(db.poll.delete).toHaveBeenCalledWith({where:{id:targetId}});
  });
  test('remove a comment soft-deletes it and invalidates cached AI',async()=>{
    db.moderationReport.findUnique.mockResolvedValue({...report,targetType:'COMMENT'});
    await ModerationService.resolve(adminId,reportId,'REMOVE');
    expect(db.comment.update).toHaveBeenCalledWith({where:{id:targetId},data:{isHidden:true,isDeleted:true}});
    expect(db.aIAnalysis.deleteMany).toHaveBeenCalledTimes(1);
  });
  test('resolved report cannot be resolved again; missing report returns 404',async()=>{
    db.moderationReport.findUnique.mockResolvedValue({...report,status:'RESOLVED'});
    await expect(ModerationService.resolve(adminId,reportId,'HIDE')).rejects.toMatchObject({code:'ALREADY_RESOLVED'});
    db.moderationReport.findUnique.mockResolvedValue(null);
    await expect(ModerationService.resolve(adminId,reportId,'HIDE')).rejects.toMatchObject({status:404});
  });
  test('list returns report preview and pagination; counts are returned',async()=>{
    db.moderationReport.findMany.mockResolvedValue([report]);
    db.poll.findMany.mockResolvedValue([{id:targetId,title:'Poll',description:null,isHidden:false}]);
    db.comment.findMany.mockResolvedValue([]);
    expect(await ModerationService.list(adminId,{page:1,pageSize:20,status:'PENDING'})).toMatchObject({data:[{preview:{text:'Poll',pollId:targetId}}],meta:{total:1,totalPages:1}});
    expect(await ModerationService.stats(adminId)).toEqual({pending:1,resolvedToday:1});
  });
  test('HTTP RBAC, validation and report response',async()=>{
    const app=createApp();
    const user=jwt.sign({sub:randomUUID(),role:'USER'},process.env.JWT_SECRET!);
    expect((await request(app).get('/api/admin/reports').set('Authorization','Bearer '+user)).status).toBe(403);
    expect((await request(app).post('/api/reports').send(input)).status).toBe(401);
    expect((await request(app).post('/api/reports').set('Authorization','Bearer '+user).send({...input,targetId:'bad'})).status).toBe(400);
    db.moderationReport.findUnique.mockResolvedValue(null);
    expect((await request(app).post('/api/reports').set('Authorization','Bearer '+user).send(input)).status).toBe(201);
  });
});

describe('moderation HTTP endpoints', () => {
  test('admin routes list, stats, resolve and reject invalid action', async () => {
    const app=createApp();
    const token='Bearer '+jwt.sign({sub:adminId,role:'ADMIN'},process.env.JWT_SECRET!);
    db.moderationReport.findMany.mockResolvedValue([]);
    db.poll.findMany.mockResolvedValue([]);
    db.comment.findMany.mockResolvedValue([]);
    expect((await request(app).get('/api/admin/reports?status=PENDING').set('Authorization',token)).status).toBe(200);
    expect((await request(app).get('/api/admin/stats').set('Authorization',token)).body.data.pending).toBe(1);
    expect((await request(app).post('/api/admin/reports/'+reportId+'/resolve').set('Authorization',token).send({action:'BAD'})).status).toBe(400);
    expect((await request(app).post('/api/admin/reports/'+reportId+'/resolve').set('Authorization',token).send({action:'DISMISS'})).status).toBe(200);
  });
  test('sixth report is rate-limited per member', async () => {
    const app=createApp();
    const token='Bearer '+jwt.sign({sub:randomUUID(),role:'USER'},process.env.JWT_SECRET!);
    db.moderationReport.findUnique.mockResolvedValue(null);
    for (let i=0;i<5;i++) expect((await request(app).post('/api/reports').set('Authorization',token).send({...input,targetId:randomUUID()})).status).toBe(201);
    expect((await request(app).post('/api/reports').set('Authorization',token).send(input)).status).toBe(429);
  });
});
