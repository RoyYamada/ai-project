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
        ;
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZGVlcFNlZWsuY29udHJvbGxlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL3NyYy9jb250cm9sbGVyL2RlZXBTZWVrLmNvbnRyb2xsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7Ozs7O0FBQUEseUNBQWdFO0FBQ2hFLDRFQUF3RTtBQUlqRSxJQUFNLGtCQUFrQixHQUF4QixNQUFNLGtCQUFrQjtJQU92QixBQUFOLEtBQUssQ0FBQyxLQUFLLENBQ0QsSUFBcUU7O1FBRTdFLElBQUk7WUFDRixTQUFTO1lBQ1QsSUFBSSxDQUFDLElBQUksQ0FBQyxRQUFRLElBQUksT0FBTyxJQUFJLENBQUMsUUFBUSxLQUFLLFFBQVEsRUFBRTtnQkFDdkQsT0FBTyxFQUFFLE9BQU8sRUFBRSxLQUFLLEVBQUUsT0FBTyxFQUFFLGNBQWMsRUFBRSxDQUFDO2FBQ3BEO1lBQ0QsTUFBTSxHQUFHLEdBQ1AsQ0FBQSxNQUFBLE1BQUMsSUFBSSxDQUFDLEdBQVcsMENBQUUsSUFBSSwwQ0FBRSxHQUFHO2dCQUM1QixDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxJQUFJLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUM7WUFDcEUsTUFBTSxRQUFRLEdBQUcsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUztnQkFDOUIsQ0FBQyxDQUFDLEdBQUcsTUFBTSxDQUFDLEdBQUcsSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUUsSUFBSSxPQUFPLENBQUMsSUFBSSxNQUFNLENBQUMsSUFBSSxDQUFDLFNBQVMsQ0FBQyxFQUFFO2dCQUN0RSxDQUFDLENBQUMsTUFBTSxDQUFDLEdBQUcsSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEVBQUUsSUFBSSxJQUFJLENBQUMsR0FBRyxFQUFFLENBQUMsQ0FBQztZQUM3QyxNQUFNLE1BQU0sR0FBRyxNQUFNLElBQUksQ0FBQyxvQkFBb0IsQ0FBQyxZQUFZLENBQ3pELElBQUksQ0FBQyxRQUFRLEVBQ2IsUUFBUSxFQUNSLElBQUksQ0FBQyxZQUFZLENBQ2xCLENBQUM7WUFDRixPQUFPO2dCQUNMLE9BQU8sRUFBRSxJQUFJO2dCQUNiLE9BQU8sRUFBRSxRQUFRO2dCQUNqQixRQUFRLEVBQUUsSUFBSSxDQUFDLFFBQVE7Z0JBQ3ZCLE1BQU0sRUFBRSxNQUFNO2FBQ2YsQ0FBQztTQUNIO1FBQUMsT0FBTyxLQUFLLEVBQUU7WUFDZCxPQUFPLENBQUMsS0FBSyxDQUFDLG9CQUFvQixFQUFFLEtBQUssQ0FBQyxDQUFDO1lBQzNDLE9BQU87Z0JBQ0wsT0FBTyxFQUFFLEtBQUs7Z0JBQ2QsT0FBTyxFQUFFLFdBQVc7Z0JBQ3BCLEtBQUssRUFBRSxNQUFNLENBQUMsS0FBSyxDQUFDO2FBQ3JCLENBQUM7U0FDSDtJQUNILENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxVQUFVLENBQVMsSUFBOEM7O1FBQ3JFLElBQUksQ0FBQyxDQUFBLElBQUksYUFBSixJQUFJLHVCQUFKLElBQUksQ0FBRSxRQUFRLENBQUEsSUFBSSxPQUFPLElBQUksQ0FBQyxRQUFRLEtBQUssUUFBUSxFQUFFO1lBQ3hELE9BQU8sRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLE9BQU8sRUFBRSxjQUFjLEVBQUUsQ0FBQztTQUNwRDtRQUNELE1BQU0sR0FBRyxHQUNQLENBQUEsTUFBQSxNQUFDLElBQUksQ0FBQyxHQUFXLDBDQUFFLElBQUksMENBQUUsR0FBRztZQUM1QixDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxJQUFJLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUM7UUFDcEUsTUFBTSxRQUFRLEdBQUcsQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUztZQUM5QixDQUFDLENBQUMsR0FBRyxNQUFNLENBQUMsR0FBRyxJQUFJLElBQUksQ0FBQyxHQUFHLENBQUMsRUFBRSxJQUFJLE9BQU8sQ0FBQyxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsU0FBUyxDQUFDLEVBQUU7WUFDdEUsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxHQUFHLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLElBQUksSUFBSSxDQUFDLEdBQUcsRUFBRSxDQUFDLENBQUM7UUFDN0MsTUFBTSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsb0JBQW9CLENBQUMsaUJBQWlCLENBQzlELElBQUksQ0FBQyxRQUFRLEVBQ2IsUUFBUSxDQUNULENBQUM7UUFDRixPQUFPLE1BQU0sQ0FBQztJQUNoQixDQUFDO0lBR0ssQUFBTixLQUFLLENBQUMsYUFBYSxDQUFTLElBQStDOztRQUN6RSxNQUFNLEdBQUcsR0FDUCxDQUFBLE1BQUEsTUFBQyxJQUFJLENBQUMsR0FBVywwQ0FBRSxJQUFJLDBDQUFFLEdBQUc7WUFDNUIsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxLQUFLLENBQUMsSUFBSSxDQUFDLEVBQUUsQ0FBQyxDQUFDO1FBQ3BFLElBQUksR0FBRyxHQUFHLEVBQUUsQ0FBQztRQUNiLElBQUksSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFFBQVEsRUFBRTtZQUNsQixHQUFHLEdBQUcsTUFBTSxDQUFDLElBQUksQ0FBQyxRQUFRLENBQUMsQ0FBQztTQUM3QjthQUFNLElBQUksQ0FBQSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUyxLQUFJLEdBQUcsRUFBRTtZQUNqQyxHQUFHLEdBQUcsR0FBRyxNQUFNLENBQUMsR0FBRyxDQUFDLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxTQUFTLENBQUMsRUFBRSxDQUFDO1NBQ2xEO2FBQU07WUFDTCxPQUFPLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxPQUFPLEVBQUUsMkJBQTJCLEVBQUUsQ0FBQztTQUNqRTtRQUNELE1BQU0sTUFBTSxHQUFHLE1BQU0sSUFBSSxDQUFDLG9CQUFvQixDQUFDLGdCQUFnQixDQUFDLEdBQUcsQ0FBQyxDQUFDO1FBQ3JFLE9BQU8sTUFBTSxDQUFDO0lBQ2hCLENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxXQUFXLENBQVMsSUFBK0M7O1FBQ3ZFLE1BQU0sR0FBRyxHQUNQLENBQUEsTUFBQSxNQUFDLElBQUksQ0FBQyxHQUFXLDBDQUFFLElBQUksMENBQUUsR0FBRztZQUM1QixDQUFDLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxJQUFJLElBQUksQ0FBQyxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsRUFBRSxDQUFDLENBQUM7UUFDcEUsSUFBSSxHQUFHLEdBQUcsRUFBRSxDQUFDO1FBQ2IsSUFBSSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsUUFBUSxFQUFFO1lBQ2xCLEdBQUcsR0FBRyxNQUFNLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBQyxDQUFDO1NBQzdCO2FBQU0sSUFBSSxJQUFJLGFBQUosSUFBSSx1QkFBSixJQUFJLENBQUUsU0FBUyxFQUFFO1lBQzFCLEdBQUcsR0FBRyxHQUFHLE1BQU0sQ0FBQyxHQUFHLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLElBQUksT0FBTyxDQUFDLElBQUksTUFBTSxDQUN0RCxJQUFJLENBQUMsU0FBUyxDQUNmLEVBQUUsQ0FBQztTQUNMO2FBQU07WUFDTCxPQUFPLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxPQUFPLEVBQUUsMkJBQTJCLEVBQUUsQ0FBQztTQUNqRTtRQUNELE1BQU0sTUFBTSxHQUFHLE1BQU0sSUFBSSxDQUFDLG9CQUFvQixDQUFDLGlCQUFpQixDQUFDLEdBQUcsQ0FBQyxDQUFDO1FBQ3RFLE9BQU8sRUFBRSxPQUFPLEVBQUUsTUFBTSxDQUFDLE9BQU8sRUFBRSxRQUFRLEVBQUUsTUFBTSxDQUFDLFFBQVEsRUFBRSxDQUFDO0lBQ2hFLENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxRQUFRO1FBQ1osTUFBTSxNQUFNLEdBQUcsTUFBTSxJQUFJLENBQUMsb0JBQW9CLENBQUMsY0FBYyxFQUFFLENBQUM7UUFDaEUsT0FBUSxFQUFFLE9BQU8sRUFBRSxNQUFNLENBQUMsT0FBTyxFQUFFLFNBQVMsRUFBRSxNQUFNLENBQUMsU0FBUyxFQUFFLENBQUM7UUFBQSxDQUFDO0lBQ3BFLENBQUM7SUFFRDs7T0FFRztJQUVHLEFBQU4sS0FBSyxDQUFDLFdBQVcsQ0FDUCxJQUFxRTs7UUFFN0UsTUFBTSxHQUFHLEdBQUcsSUFBSSxDQUFDLEdBQUcsQ0FBQztRQUNyQixJQUFJO1lBQ0YsU0FBUztZQUNULElBQUksQ0FBQyxJQUFJLENBQUMsUUFBUSxJQUFJLE9BQU8sSUFBSSxDQUFDLFFBQVEsS0FBSyxRQUFRLEVBQUU7Z0JBQ3ZELEdBQUcsQ0FBQyxJQUFJLEdBQUcsSUFBSSxDQUFDLFNBQVMsQ0FBQztvQkFDeEIsSUFBSSxFQUFFLE9BQU87b0JBQ2IsT0FBTyxFQUFFLGNBQWM7aUJBQ3hCLENBQUMsQ0FBQztnQkFDSCxPQUFPO2FBQ1I7WUFFRCxpQ0FBaUM7WUFDakMsR0FBRyxDQUFDLEdBQUcsQ0FBQyxjQUFjLEVBQUUsa0NBQWtDLENBQUMsQ0FBQztZQUM1RCxHQUFHLENBQUMsR0FBRyxDQUFDLGVBQWUsRUFBRSx3QkFBd0IsQ0FBQyxDQUFDO1lBQ25ELEdBQUcsQ0FBQyxHQUFHLENBQUMsWUFBWSxFQUFFLFlBQVksQ0FBQyxDQUFDO1lBQ3BDLEdBQUcsQ0FBQyxHQUFHLENBQUMsNkJBQTZCLEVBQUUsR0FBRyxDQUFDLENBQUM7WUFDNUMsR0FBRyxDQUFDLE9BQU8sR0FBRyxLQUFLLENBQUM7WUFFcEIsa0JBQWtCO1lBQ2xCLElBQUksZ0JBQWdCLEdBQUcsS0FBSyxDQUFDO1lBRTdCLFdBQVc7WUFDWCxHQUFHLENBQUMsR0FBRyxDQUFDLEVBQUUsQ0FBQyxPQUFPLEVBQUUsR0FBRyxFQUFFO2dCQUN2QixnQkFBZ0IsR0FBRyxJQUFJLENBQUM7Z0JBQ3hCLE9BQU8sQ0FBQyxHQUFHLENBQUMsc0NBQXNDLENBQUMsQ0FBQztZQUN0RCxDQUFDLENBQUMsQ0FBQztZQUNILEdBQUcsQ0FBQyxHQUFHLENBQUMsRUFBRSxDQUFDLE9BQU8sRUFBRSxHQUFHLEVBQUU7Z0JBQ3ZCLGdCQUFnQixHQUFHLElBQUksQ0FBQztZQUMxQixDQUFDLENBQUMsQ0FBQztZQUNILEdBQUcsQ0FBQyxHQUFHLENBQUMsRUFBRSxDQUFDLE9BQU8sRUFBRSxHQUFHLEVBQUU7Z0JBQ3ZCLGdCQUFnQixHQUFHLElBQUksQ0FBQztZQUMxQixDQUFDLENBQUMsQ0FBQztZQUVILE1BQU0sR0FBRyxHQUNQLENBQUEsTUFBQSxNQUFDLElBQUksQ0FBQyxHQUFXLDBDQUFFLElBQUksMENBQUUsR0FBRztnQkFDNUIsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssSUFBSSxJQUFJLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxJQUFJLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxLQUFLLENBQUMsSUFBSSxDQUFDLEVBQUUsQ0FBQyxDQUFDO1lBQ3BFLE1BQU0sUUFBUSxHQUFHLENBQUEsSUFBSSxhQUFKLElBQUksdUJBQUosSUFBSSxDQUFFLFNBQVM7Z0JBQzlCLENBQUMsQ0FBQyxHQUFHLE1BQU0sQ0FBQyxHQUFHLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLElBQUksT0FBTyxDQUFDLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxTQUFTLENBQUMsRUFBRTtnQkFDdEUsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxHQUFHLElBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLElBQUksSUFBSSxDQUFDLEdBQUcsRUFBRSxDQUFDLENBQUM7WUFDN0MsTUFBTSxNQUFNLEdBQVEsTUFBTSxJQUFJLENBQUMsb0JBQW9CLENBQUMsV0FBVyxDQUM3RCxJQUFJLENBQUMsUUFBUSxFQUNiLFFBQVEsRUFDUixJQUFJLENBQUMsWUFBWSxDQUNsQixDQUFDO1lBQ0YsOENBQThDO1lBQzlDLDRCQUE0QjtZQUM1QixnQ0FBZ0M7WUFDaEMseUZBQXlGO1lBQ3pGLDZFQUE2RTtZQUM3RSxpRkFBaUY7WUFDakYsMEJBQTBCO1lBQzFCLGdDQUFnQztZQUNoQyxtREFBbUQ7WUFDbkQsc0RBQXNEO1lBQ3RELE1BQU07WUFDTiwyQ0FBMkM7WUFDM0MsK0NBQStDO1lBQy9DLCtHQUErRztZQUMvRyxNQUFNO1lBQ04sa0RBQWtEO1lBQ2xELHdGQUF3RjtZQUN4RiwrRkFBK0Y7WUFDL0Ysb0ZBQW9GO1lBQ3BGLHdFQUF3RTtZQUN4RSxrQkFBa0I7WUFDbEIsS0FBSztZQUNMLE1BQU0sRUFBRSxzQkFBc0IsRUFBRSxHQUFHLE9BQU8sQ0FBQyxxQkFBcUIsQ0FBQyxDQUFDO1lBRWxFLElBQUksTUFBTSxJQUFJLE9BQU8sTUFBTSxDQUFDLE1BQU0sQ0FBQyxhQUFhLENBQUMsS0FBSyxVQUFVLEVBQUU7Z0JBQ2hFLElBQUksS0FBSyxFQUFFLE1BQU0sSUFBSSxJQUFJLE1BQWEsRUFBRTtvQkFDdEMsSUFBSSxnQkFBZ0IsRUFBRTt3QkFDcEIsTUFBTTtxQkFDUDtvQkFDRCxNQUFNLE9BQU8sR0FBRyxzQkFBc0IsQ0FBQyxJQUFJLENBQUMsQ0FBQztvQkFDN0MsSUFBSSxDQUFDLE9BQU8sSUFBSSxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUMsQ0FBQyxJQUFJLEVBQUU7d0JBQUUsU0FBUztvQkFDbEQsTUFBTSxPQUFPLEdBQUcsSUFBSSxDQUFDLFNBQVMsQ0FBQyxFQUFFLElBQUksRUFBRSxTQUFTLEVBQUUsT0FBTyxFQUFFLENBQUMsQ0FBQztvQkFDN0QsR0FBRyxDQUFDLEdBQUcsQ0FBQyxLQUFLLENBQUMsU0FBUyxPQUFPLE1BQU0sQ0FBQyxDQUFDO29CQUN0QyxJQUFJLEdBQUcsQ0FBQyxHQUFHLENBQUMsTUFBTSxFQUFFO3dCQUNsQixHQUFHLENBQUMsR0FBRyxDQUFDLE1BQU0sRUFBRSxDQUFDO3FCQUNsQjtpQkFDRjtnQkFDRCxHQUFHLENBQUMsR0FBRyxDQUFDLEdBQUcsRUFBRSxDQUFDO2FBQ2Y7aUJBQU07Z0JBQ0wsSUFBSSxRQUFRLEdBQVEsTUFBTSxDQUFDO2dCQUMzQixJQUFJLENBQUMsUUFBUSxJQUFJLE9BQU8sUUFBUSxDQUFDLElBQUksS0FBSyxVQUFVLEVBQUU7b0JBQ3BELElBQUksTUFBTSxJQUFJLE9BQU8sTUFBTSxDQUFDLE1BQU0sQ0FBQyxhQUFhLENBQUMsS0FBSyxVQUFVLEVBQUU7d0JBQ2hFLFFBQVEsR0FBRyxNQUFNLENBQUMsTUFBTSxDQUFDLGFBQWEsQ0FBQyxFQUFFLENBQUM7cUJBQzNDO3lCQUFNO3dCQUNMLE1BQU0sSUFBSSxTQUFTLENBQUMsd0JBQXdCLENBQUMsQ0FBQztxQkFDL0M7aUJBQ0Y7Z0JBQ0QsSUFBSSxNQUFNLENBQUM7Z0JBQ1gsR0FBRztvQkFDRCxJQUFJLGdCQUFnQixFQUFFO3dCQUNwQixNQUFNO3FCQUNQO29CQUNELE1BQU0sR0FBRyxNQUFNLFFBQVEsQ0FBQyxJQUFJLEVBQUUsQ0FBQztvQkFDL0IsSUFBSSxDQUFDLE1BQU0sQ0FBQyxJQUFJLElBQUksTUFBTSxDQUFDLEtBQUssRUFBRTt3QkFDaEMsTUFBTSxPQUFPLEdBQUcsc0JBQXNCLENBQUMsTUFBTSxDQUFDLEtBQUssQ0FBQyxDQUFDO3dCQUNyRCxJQUFJLENBQUMsT0FBTyxJQUFJLENBQUMsTUFBTSxDQUFDLE9BQU8sQ0FBQyxDQUFDLElBQUksRUFBRTs0QkFBRSxTQUFTO3dCQUNsRCxNQUFNLE9BQU8sR0FBRyxJQUFJLENBQUMsU0FBUyxDQUFDLEVBQUUsSUFBSSxFQUFFLFNBQVMsRUFBRSxPQUFPLEVBQUUsQ0FBQyxDQUFDO3dCQUM3RCxHQUFHLENBQUMsR0FBRyxDQUFDLEtBQUssQ0FBQyxTQUFTLE9BQU8sTUFBTSxDQUFDLENBQUM7d0JBQ3RDLElBQUksR0FBRyxDQUFDLEdBQUcsQ0FBQyxNQUFNLEVBQUU7NEJBQ2xCLEdBQUcsQ0FBQyxHQUFHLENBQUMsTUFBTSxFQUFFLENBQUM7eUJBQ2xCO3dCQUNELE1BQU0sSUFBSSxPQUFPLENBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQyxVQUFVLENBQUMsT0FBTyxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUM7cUJBQ3REO2lCQUNGLFFBQVEsQ0FBQyxNQUFNLENBQUMsSUFBSSxFQUFFO2dCQUN2QixHQUFHLENBQUMsR0FBRyxDQUFDLEdBQUcsRUFBRSxDQUFDO2FBQ2Y7U0FDRjtRQUFDLE9BQU8sS0FBSyxFQUFFO1lBQ2QsT0FBTyxDQUFDLEtBQUssQ0FBQyxzQkFBc0IsRUFBRSxLQUFLLENBQUMsQ0FBQztZQUU3QyxTQUFTO1lBQ1QsR0FBRyxDQUFDLEdBQUcsQ0FBQyxjQUFjLEVBQUUsa0JBQWtCLENBQUMsQ0FBQztZQUM1QyxHQUFHLENBQUMsSUFBSSxHQUFHLElBQUksQ0FBQyxTQUFTLENBQUM7Z0JBQ3hCLElBQUksRUFBRSxPQUFPO2dCQUNiLE9BQU8sRUFBRSxjQUNQLEtBQUssWUFBWSxLQUFLLENBQUMsQ0FBQyxDQUFDLEtBQUssQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxLQUFLLENBQ3ZELEVBQUU7YUFDSCxDQUFDLENBQUM7U0FDSjtJQUNILENBQUM7SUFHSyxBQUFOLEtBQUssQ0FBQyxJQUFJO1FBQ1IsSUFBSTtZQUNGLHlCQUF5QjtZQUN6QixPQUFPO2dCQUNMLE9BQU8sRUFBRSxJQUFJO2dCQUNiLE9BQU8sRUFBRSxzQkFBc0I7Z0JBQy9CLGdCQUFnQixFQUFFLENBQUMsQ0FBQyxJQUFJLENBQUMsb0JBQW9CO2FBQzlDLENBQUM7U0FDSDtRQUFDLE9BQU8sS0FBSyxFQUFFO1lBQ2QsT0FBTyxDQUFDLEtBQUssQ0FBQyxrQkFBa0IsRUFBRSxLQUFLLENBQUMsQ0FBQztZQUN6QyxPQUFPLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLEtBQUssRUFBRSxNQUFNLENBQUMsS0FBSyxDQUFDLEVBQUUsQ0FBQztTQUNsRTtJQUNILENBQUM7Q0FDRixDQUFBO0FBdlBZLGdEQUFrQjtBQUU3QjtJQURDLElBQUEsYUFBTSxHQUFFOzhCQUNjLDRDQUFvQjtnRUFBQztBQUU1QztJQURDLElBQUEsYUFBTSxHQUFFOzsrQ0FDSztBQUdSO0lBREwsSUFBQSxXQUFJLEVBQUMsUUFBUSxDQUFDO0lBRVosV0FBQSxJQUFBLFdBQUksR0FBRSxDQUFBOzs7OytDQWdDUjtBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsYUFBYSxDQUFDO0lBQ0YsV0FBQSxJQUFBLFdBQUksR0FBRSxDQUFBOzs7O29EQWV2QjtBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsaUJBQWlCLENBQUM7SUFDSCxXQUFBLElBQUEsV0FBSSxHQUFFLENBQUE7Ozs7dURBYzFCO0FBR0s7SUFETCxJQUFBLFdBQUksRUFBQyxlQUFlLENBQUM7SUFDSCxXQUFBLElBQUEsV0FBSSxHQUFFLENBQUE7Ozs7cURBZ0J4QjtBQUdLO0lBREwsSUFBQSxXQUFJLEVBQUMsWUFBWSxDQUFDOzs7O2tEQUlsQjtBQU1LO0lBREwsSUFBQSxXQUFJLEVBQUMsZUFBZSxDQUFDO0lBRW5CLFdBQUEsSUFBQSxXQUFJLEdBQUUsQ0FBQTs7OztxREE0SFI7QUFHSztJQURMLElBQUEsV0FBSSxFQUFDLE9BQU8sQ0FBQzs7Ozs4Q0FhYjs2QkF0UFUsa0JBQWtCO0lBRDlCLElBQUEsaUJBQVUsRUFBQyxXQUFXLENBQUM7R0FDWCxrQkFBa0IsQ0F1UDlCIn0=