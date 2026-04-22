"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeepSeekController = void 0;
const core_1 = require("@midwayjs/core");
const deepSeekAgent_service_1 = require("../service/deepSeekAgent.service");
let DeepSeekController = class DeepSeekController {
    async query(body) {
        var _a, _b;
        try {
            // 验证请求参数
            if (!body.question || typeof body.question !== 'string') {
                return { success: false, message: '问题参数必须是非空字符串' };
            }
            const uid = ((_b = (_a = this.ctx) === null || _a === void 0 ? void 0 : _a.user) === null || _b === void 0 ? void 0 : _b.uid) ||
                (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
            const threadId = (body === null || body === void 0 ? void 0 : body.sessionId)
                ? `${String(uid || this.ctx.ip || 'guest')}:${String(body.sessionId)}`
                : String(uid || this.ctx.ip || Date.now());
            const result = await this.deepSeekAgentService.processQuery(body.question, threadId, body.systemPrompt);
            return {
                success: true,
                message: '查询处理成功',
                question: body.question,
                result: result,
            };
        }
        catch (error) {
            console.error('处理DeepSeek请求时发生错误:', error);
            return {
                success: false,
                message: '处理请求时发生错误',
                error: String(error),
            };
        }
    }
    async structured(body) {
        var _a, _b;
        if (!(body === null || body === void 0 ? void 0 : body.question) || typeof body.question !== 'string') {
            return { success: false, message: '问题参数必须是非空字符串' };
        }
        const uid = ((_b = (_a = this.ctx) === null || _a === void 0 ? void 0 : _a.user) === null || _b === void 0 ? void 0 : _b.uid) ||
            (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
        const threadId = (body === null || body === void 0 ? void 0 : body.sessionId)
            ? `${String(uid || this.ctx.ip || 'guest')}:${String(body.sessionId)}`
            : String(uid || this.ctx.ip || Date.now());
        const result = await this.deepSeekAgentService.processStructured(body.question, threadId);
        return result;
    }
    async threadHistory(body) {
        var _a, _b;
        const uid = ((_b = (_a = this.ctx) === null || _a === void 0 ? void 0 : _a.user) === null || _b === void 0 ? void 0 : _b.uid) ||
            (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
        let tid = '';
        if (body === null || body === void 0 ? void 0 : body.threadId) {
            tid = String(body.threadId);
        }
        else if ((body === null || body === void 0 ? void 0 : body.sessionId) && uid) {
            tid = `${String(uid)}:${String(body.sessionId)}`;
        }
        else {
            return { success: false, message: 'threadId 或 sessionId 必须提供' };
        }
        const result = await this.deepSeekAgentService.getThreadHistory(tid);
        return result;
    }
    async purgeThread(body) {
        var _a, _b;
        const uid = ((_b = (_a = this.ctx) === null || _a === void 0 ? void 0 : _a.user) === null || _b === void 0 ? void 0 : _b.uid) ||
            (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
        let tid = '';
        if (body === null || body === void 0 ? void 0 : body.threadId) {
            tid = String(body.threadId);
        }
        else if (body === null || body === void 0 ? void 0 : body.sessionId) {
            tid = `${String(uid || this.ctx.ip || 'guest')}:${String(body.sessionId)}`;
        }
        else {
            return { success: false, message: 'threadId 或 sessionId 必须提供' };
        }
        const result = await this.deepSeekAgentService.purgeThreadMemory(tid);
        return { success: result.success, affected: result.affected };
    }
    async purgeAll() {
        const result = await this.deepSeekAgentService.purgeAllMemory();
        return { success: result.success, truncated: result.truncated };
    }
    /**
     * 流式响应接口，用于实时返回模型生成的内容
     */
    async streamQuery(body) {
        var _a, _b;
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
            const uid = ((_b = (_a = this.ctx) === null || _a === void 0 ? void 0 : _a.user) === null || _b === void 0 ? void 0 : _b.uid) ||
                (this.ctx.state && this.ctx.state.user && this.ctx.state.user.id);
            const threadId = (body === null || body === void 0 ? void 0 : body.sessionId)
                ? `${String(uid || this.ctx.ip || 'guest')}:${String(body.sessionId)}`
                : String(uid || this.ctx.ip || Date.now());
            const stream = await this.deepSeekAgentService.streamQuery(body.question, threadId, body.systemPrompt);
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
                for await (const part of stream) {
                    if (connectionClosed) {
                        break;
                    }
                    const content = extractContentFromPart(part);
                    if (!content || !String(content).trim())
                        continue;
                    const payload = JSON.stringify({ type: 'content', content });
                    ctx.res.write(`data: ${payload}\n\n`);
                    if (ctx.res.uncork) {
                        ctx.res.uncork();
                    }
                }
                ctx.res.end();
            }
            else {
                let iterator = stream;
                if (!iterator || typeof iterator.next !== 'function') {
                    if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
                        iterator = stream[Symbol.asyncIterator]();
                    }
                    else {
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
                        if (!content || !String(content).trim())
                            continue;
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
        }
        catch (error) {
            console.error('处理DeepSeek流式请求时发生错误:', error);
            // 发送错误信息
            ctx.set('Content-Type', 'application/json');
            ctx.body = JSON.stringify({
                type: 'error',
                content: `处理请求时发生错误: ${error instanceof Error ? error.message : String(error)}`,
            });
        }
    }
    async test() {
        try {
            // 提供一个简单的测试接口，验证服务是否正常工作
            return {
                success: true,
                message: 'DeepSeekAgent控制器测试成功',
                serviceAvailable: !!this.deepSeekAgentService,
            };
        }
        catch (error) {
            console.error('DeepSeek控制器测试失败:', error);
            return { success: false, message: '测试失败', error: String(error) };
        }
    }
};
exports.DeepSeekController = DeepSeekController;
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", deepSeekAgent_service_1.DeepSeekAgentService)
], DeepSeekController.prototype, "deepSeekAgentService", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", Object)
], DeepSeekController.prototype, "ctx", void 0);
__decorate([
    (0, core_1.Post)('/query'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], DeepSeekController.prototype, "query", null);
__decorate([
    (0, core_1.Post)('/structured'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], DeepSeekController.prototype, "structured", null);
__decorate([
    (0, core_1.Post)('/thread-history'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], DeepSeekController.prototype, "threadHistory", null);
__decorate([
    (0, core_1.Post)('/purge-thread'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], DeepSeekController.prototype, "purgeThread", null);
__decorate([
    (0, core_1.Post)('/purge-all'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DeepSeekController.prototype, "purgeAll", null);
__decorate([
    (0, core_1.Post)('/stream-query'),
    __param(0, (0, core_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], DeepSeekController.prototype, "streamQuery", null);
__decorate([
    (0, core_1.Post)('/test'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DeepSeekController.prototype, "test", null);
exports.DeepSeekController = DeepSeekController = __decorate([
    (0, core_1.Controller)('/deepseek')
], DeepSeekController);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZGVlcFNlZWsuY29udHJvbGxlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL3NyYy9jb250cm9sbGVyL2RlZXBTZWVrLmNvbnRyb2xsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7O0FBQUEseUNBQWdFO0FBQ2hFLDRFQUF3RTtBQUlqRSxJQUFNLGtCQUFrQixHQUF4QixNQUFNLGtCQUFrQjtJQU92QixBQUFOLEtBQUssQ0FBQyxLQUFLLENBQ0QsSUFBcUU7O1FBRTdFLElBQUk7WUFDRixTQUFTO1lBQ1QsSUFBSSxDQUFDLElBQUksQ0FBQyxRQUFRLElBQUksT0FBTyxJQUFJLENBQUMsUUFBUSxLQUFLLFFBQVEsRUFBRTtnQkFDdkQsT0FBTyxFQUFFLE9BQU8sRUFBRSxLQUFLLEVBQUUsT0FBTyxFQUFFLGNBQWMsRUFBRSxDQUFDO2FBQ3BEO1lBQ0QsTUFBTSxHQUFHLEdBQ1AsQ0FBQSxNQUFBLE1BQUMsSUFBSSxDQUFDLEdBQVcsMENBQUUsSUFBSSwwQ0FBRSxHQUFHO2dCQUM1QixDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxJQUFJLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUM7WUFDcEUsTUFBTSxRQUFRLEdBQUcsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUztnQkFDOUIsQ0FBQyxDQUFDLEdBQUcsTUFBTSxDQUFDLEdBQUcsSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUUsSUFBSSxPQUFPLENBQUMsSUFBSSxNQUFNLENBQUMsSUFBSSxDQUFDLFNBQVMsQ0FBQyxFQUFFO2dCQUN0RSxDQUFDLENBQUMsTUFBTSxDQUFDLEdBQUcsSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUUsSUFBSSxJQUFJLENBQUMsR0FBRyxFQUFFLENBQUMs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