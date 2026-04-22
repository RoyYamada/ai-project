import { Controller, Post, Body, Inject } from '@midwayjs/core';
import { ChatSessionService } from '../service/chatSession.service';
import { Context } from '@midwayjs/koa';

@Controller('/chat-session')
export class ChatSessionController {
  @Inject()
  chatSessionService: ChatSessionService;

  @Inject()
  ctx: Context;

  private getUserId(): string {
    return (
      (this.ctx as any)?.user?.uid ||
      (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id) ||
      this.ctx.ip ||
      'guest'
    );
  }

  @Post('/create')
  async create(@Body() body: { title?: string; tags?: string[]; metadata?: any }) {
    const userId = this.getUserId();
    const result = await this.chatSessionService.create(
      userId,
      body.title,
      body.tags,
      body.metadata
    );
    return { success: true, data: result };
  }

  @Post('/list')
  async list(@Body() body: { page?: number; pageSize?: number }) {
    const userId = this.getUserId();
    const page = body?.page || 1;
    const pageSize = body?.pageSize || 20;
    const result = await this.chatSessionService.list(userId, Number(page), Number(pageSize));
    return { success: true, data: result };
  }

  @Post('/rename')
  async rename(@Body() body: { id: string; title: string }) {
    const userId = this.getUserId();
    if (!body.id || !body.title) {
      return { success: false, message: 'id 和 title 不能为空' };
    }
    const result = await this.chatSessionService.rename(userId, body.id, body.title);
    return { success: !!result, data: result };
  }

  @Post('/remove')
  async remove(@Body() body: { id: string }) {
    const userId = this.getUserId();
    if (!body.id) {
      return { success: false, message: 'id 不能为空' };
    }
    const result = await this.chatSessionService.remove(userId, body.id);
    return { success: result };
  }
}
