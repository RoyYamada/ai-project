import { Provide } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/orm';
import { Repository } from 'typeorm';
import { ChatSession } from '../entity/chatSession';

@Provide()
export class ChatSessionService {
  @InjectEntityModel(ChatSession)
  sessionRepo?: Repository<ChatSession>;

  private async execWithAutoSync<T>(op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (e: any) {
      const msg = String(e?.message || e);
      const code = String((e && (e.code || e.errno)) || '');
      if (code === '42P01' || /chat_sessions/i.test(msg)) {
        await this.sessionRepo.manager.connection.synchronize();
        return await op();
      }
      throw e;
    }
  }

  private makeId() {
    const c = require('crypto');
    if (c.randomUUID) return c.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  private buildThreadId(userId: string, sessionId: string) {
    return `${String(userId)}:${String(sessionId)}`;
  }

  async create(
    userId: string,
    title?: string,
    tags?: string[],
    metadata?: any
  ) {
    return this.execWithAutoSync(async () => {
      const id = this.makeId();
      const s = new ChatSession();
      s.id = id;
      s.userId = String(userId);
      s.threadId = this.buildThreadId(userId, id);
      s.title = title || '新会话';
      s.status = 1;
      s.tags = tags || null;
      s.metadata = metadata || null;
      return await this.sessionRepo.save(s);
    });
  }

  async list(userId: string, page = 1, pageSize = 20) {
    return this.execWithAutoSync(async () => {
      const skip = (page - 1) * pageSize;
      const [rows, total] = await this.sessionRepo.findAndCount({
        where: { userId: String(userId) },
        order: { updatedAt: 'DESC' },
        skip,
        take: pageSize,
      });
      return { list: rows, total, page, pageSize };
    });
  }

  async rename(userId: string, id: string, title: string) {
    return this.execWithAutoSync(async () => {
      const s = await this.sessionRepo.findOne({
        where: { id: String(id), userId: String(userId) },
      });
      if (!s) return null;
      s.title = title;
      return await this.sessionRepo.save(s);
    });
  }

  async setStatus(userId: string, id: string, status: number) {
    return this.execWithAutoSync(async () => {
      const s = await this.sessionRepo.findOne({
        where: { id: String(id), userId: String(userId) },
      });
      if (!s) return null;
      s.status = status;
      return await this.sessionRepo.save(s);
    });
  }

  async remove(userId: string, id: string) {
    return this.execWithAutoSync(async () => {
      const s = await this.sessionRepo.findOne({
        where: { id: String(id), userId: String(userId) },
      });
      if (!s) return false;
      await this.sessionRepo.delete({ id: String(id), userId: String(userId) });
      return true;
    });
  }

  async getThreadId(userId: string, id: string) {
    return this.execWithAutoSync(async () => {
      const s = await this.sessionRepo.findOne({
        where: { id: String(id), userId: String(userId) },
      });
      return s ? s.threadId : null;
    });
  }
}