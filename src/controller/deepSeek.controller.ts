import { Controller, Post, Inject, Body } from '@midwayjs/core';
import { DeepSeekAgentService } from '../service/deepSeekAgent.service';
import { Context } from '@midwayjs/koa';

@Controller('/deepseek')
export class DeepSeekController {
  @Inject()
  deepSeekAgentService?: DeepSeekAgentService;
  @Inject()
  ctx?: Context;

  @Post('/query')
  async query(
    @Body() body: { question: string; sessionId?: string; systemPrompt?: string }
  ): Promise<any> {
    try {
      // 验证请求参数
      if (!body.question || typeof body.question !== 'string') {
        return { success: false, message: '问题参数必须是非空字符串' };
      }
      const uid =
        (this.ctx as any)?.user?.uid ||
        (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
      const threadId = body?.sessionId
        ? `${String(uid || this.ctx.ip || 'guest')}:${String(body.sessionId)}`
        : String(uid || this.ctx.ip || Date.now());
      const result = await this.deepSeekAgentService.processQuery(
        body.question,   
        threadId,
        body.systemPrompt
      );
      return {
        success: true,
        message: '查询处理成功',
        question: body.question,
        result: result,
      };
    } catch (error) {
      console.error('处理DeepSeek请求时发生错误:', error);
      return {
        success: false,
        message: '处理请求时发生错误',
        error: String(error),
      };
    }
  }

  @Post('/structured')
  async structured(@Body() body: { question: string; sessionId?: string }) {
    if (!body?.question || typeof body.question !== 'string') {
      return { success: false, message: '问题参数必须是非空字符串' };
    }
    const uid =
      (this.ctx as any)?.user?.uid ||
      (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
    const threadId = body?.sessionId
      ? `${String(uid || this.ctx.ip || 'guest')}:${String(body.sessionId)}`
      : String(uid || this.ctx.ip || Date.now());
    const result = await this.deepSeekAgentService.processStructured(
      body.question,
      threadId
    );
    return result;
  }

  @Post('/thread-history')
  async threadHistory(@Body() body: { threadId?: string; sessionId?: string }) {
    const uid =
      (this.ctx as any)?.user?.uid ||
      (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
    let tid = '';
    if (body?.threadId) {
      tid = String(body.threadId);
    } else if (body?.sessionId && uid) {
      tid = `${String(uid)}:${String(body.sessionId)}`;
    } else {
      return { success: false, message: 'threadId 或 sessionId 必须提供' };
    }
    const result = await this.deepSeekAgentService.getThreadHistory(tid);
    return result;
  }

  @Post('/purge-thread')
  async purgeThread(@Body() body: { threadId?: string; sessionId?: string }) {
    const uid =
      (this.ctx as any)?.user?.uid ||
      (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
    let tid = '';
    if (body?.threadId) {
      tid = String(body.threadId);
    } else if (body?.sessionId) {
      tid = `${String(uid || this.ctx.ip || 'guest')}:${String(
        body.sessionId
      )}`;
    } else {
      return { success: false, message: 'threadId 或 sessionId 必须提供' };
    }
    const result = await this.deepSeekAgentService.purgeThreadMemory(tid);
    return { success: result.success, affected: result.affected };
  }

  @Post('/purge-all')
  async purgeAll() {
    const result = await this.deepSeekAgentService.purgeAllMemory();
    return  { success: result.success, truncated: result.truncated };;
  }

  /**
   * 流式响应接口，用于实时返回模型生成的内容
   */
  @Post('/stream-query')
  async streamQuery(
    @Body() body: { question: string; sessionId?: string; systemPrompt?: string }
  ): Promise<void> {
    const ctx = this.ctx;
    try {
      // 验证请求参数
      if (!body.question || typeof body.question !== 'string') {
        ctx.body = JSON.stringify({
          type: 'error',
          content: '问题参数必须是非空字符串',
        });
        return;
      }

      // 设置响应头，启用Server-Sent Events流式传输
      ctx.set('Content-Type', 'text/event-stream; charset=utf-8');
      ctx.set('Cache-Control', 'no-cache, no-transform');
      ctx.set('Connection', 'keep-alive');
      ctx.set('Access-Control-Allow-Origin', '*');
      ctx.respond = false;

      // 创建一个标志来检测连接是否关闭
      let connectionClosed = false;

      // 监听连接关闭事件
      ctx.req.on('close', () => {
        connectionClosed = true;
        console.log('Client disconnected during streaming');
      });
      ctx.req.on('error', () => {
        connectionClosed = true;
      });
      ctx.res.on('error', () => {
        connectionClosed = true;
      });

      const uid =
        (this.ctx as any)?.user?.uid ||
        (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
      const threadId = body?.sessionId
        ? `${String(uid || this.ctx.ip || 'guest')}:${String(body.sessionId)}`
        : String(uid || this.ctx.ip || Date.now());
      const stream: any = await this.deepSeekAgentService.streamQuery(
        body.question,
        threadId,
        body.systemPrompt
      );
      // const isToolLike = (obj: any): boolean => {
      //   if (!obj) return false;
      //   const k = obj.kwargs || {};
      //   if (Array.isArray(k.tool_call_chunks) && k.tool_call_chunks.length > 0) return true;
      //   if (Array.isArray(k.tool_calls) && k.tool_calls.length > 0) return true;
      //   if (Array.isArray(obj.tool_calls) && obj.tool_calls.length > 0) return true;
      //   const idArr = obj.id;
      //   if (Array.isArray(idArr)) {
      //     const idStr = idArr.join(':').toLowerCase();
      //     if (idStr.includes('toolmessage')) return true;
      //   }
      //   if (k && typeof k.name === 'string') {
      //     const nm = String(k.name).toLowerCase();
      //     if (nm.includes('transfer_to_default_agent') || nm.includes('transfer_back_to_supervisor')) return true;
      //   }
      //   const hasName = typeof obj.name === 'string';
      //   const hasContentStr = typeof obj.content === 'string' && obj.content.trim() !== '';
      //   const hasKwargsContentStr = k && typeof k.content === 'string' && k.content.trim() !== '';
      //   if (hasName && /^transferring\s/i.test(String(obj.content || ''))) return true;
      //   if (hasName && !hasContentStr && !hasKwargsContentStr) return true;
      //   return false;
      // };
      const { extractContentFromPart } = require('../utils/lgMessages');

      if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
        for await (const part of stream as any) {
          if (connectionClosed) {
            break;
          }
          const content = extractContentFromPart(part);
          if (!content || !String(content).trim()) continue;
          const payload = JSON.stringify({ type: 'content', content });
          ctx.res.write(`data: ${payload}\n\n`);
          if (ctx.res.uncork) {
            ctx.res.uncork();
          }
        }
        ctx.res.end();
      } else {
        let iterator: any = stream;
        if (!iterator || typeof iterator.next !== 'function') {
          if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
            iterator = stream[Symbol.asyncIterator]();
          } else {
            throw new TypeError('Stream is not iterable');
          }
        }
        let result;
        do {
          if (connectionClosed) {
            break;
          }
          result = await iterator.next();
          if (!result.done && result.value) {
            const content = extractContentFromPart(result.value);
            if (!content || !String(content).trim()) continue;
            const payload = JSON.stringify({ type: 'content', content });
            ctx.res.write(`data: ${payload}\n\n`);
            if (ctx.res.uncork) {
              ctx.res.uncork();
            }
            await new Promise(resolve => setTimeout(resolve, 1));
          }
        } while (!result.done);
        ctx.res.end();
      }
    } catch (error) {
      console.error('处理DeepSeek流式请求时发生错误:', error);

      // 发送错误信息
      ctx.set('Content-Type', 'application/json');
      ctx.body = JSON.stringify({
        type: 'error',
        content: `处理请求时发生错误: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  }

  @Post('/test')
  async test() {
    try {
      // 提供一个简单的测试接口，验证服务是否正常工作
      return {
        success: true,
        message: 'DeepSeekAgent控制器测试成功',
        serviceAvailable: !!this.deepSeekAgentService,
      };
    } catch (error) {
      console.error('DeepSeek控制器测试失败:', error);
      return { success: false, message: '测试失败', error: String(error) };
    }
  }
}