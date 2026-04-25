"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeepSeekAgentService = void 0;
const deepseek_1 = require("@langchain/deepseek");
require("dotenv/config");
// import { Config, Init, Provide, Scope, ScopeEnum } from '@midwayjs/core';
const core_1 = require("@midwayjs/core");
const orm_1 = require("@midwayjs/orm");
const typeorm_1 = require("typeorm");
const document_1 = require("../entity/document");
// import { tool } from '@langchain/core/tools';
const prebuilt_1 = require("@langchain/langgraph/prebuilt");
const langgraph_1 = require("@langchain/langgraph");
const langchain_1 = require("langchain");
const pg_1 = require("pg");
const lgMessages_1 = require("../utils/lgMessages");
const z = __importStar(require("zod"));
// import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
// import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
const memory_1 = require("@langchain/classic/vectorstores/memory");
const tools_1 = require("@langchain/core/tools");
// import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/huggingface_transformers";
// import { InferenceClient } from "@huggingface/inference";
// let providerStrategyWrap: any = null;
try {
    // const mod = require('langchain');
    // if (mod && typeof mod.providerStrategy === 'function') {
    //   providerStrategyWrap = mod.providerStrategy;
    // }
}
catch (_a) { }
const wrapResponseFormat = (schema) => {
    // 针对 DeepSeek 或不支持 json_schema 的提供商，我们不使用 providerStrategy 包装
    // 因为这通常会强制开启 OpenAI 的 json_schema 模式，导致 400 错误
    // return providerStrategyWrap ? providerStrategyWrap(schema) : schema;
    return undefined; // 暂时禁用 responseFormat，改为在 Prompt 中强制要求 JSON
};
function buildPostgresConnString() {
    const raw = process.env.SPRING_DATASOURCE_URL || '';
    const u = raw;
    if (!u)
        return null;
    try {
        const url = new URL(u);
        const user = process.env.SPRING_DATASOURCE_USERNAME || '';
        const pass = process.env.SPRING_DATASOURCE_PASSWORD || '';
        let host = url.hostname;
        const port = url.port || '5432';
        const db = url.pathname.replace(/^\//, '') || 'postgres';
        const qs = url.search ? url.search : '';
        if (!user || !pass)
            return null;
        return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}/${db}${qs}`;
    }
    catch (err) {
        return null;
    }
}
function createCheckpointer() {
    const conn = buildPostgresConnString();
    if (!conn) {
        console.log('[Checkpointer] No PostgreSQL URL found, falling back to MemorySaver/InMemoryStore');
        return { saver: new langgraph_1.MemorySaver(), store: new langgraph_1.InMemoryStore() };
    }
    try {
        const mod = require('@langchain/langgraph-checkpoint-postgres');
        let saver = null;
        let store = new langgraph_1.InMemoryStore();
        if (mod &&
            mod.PostgresSaver &&
            typeof mod.PostgresSaver.fromConnString === 'function') {
            try {
                console.log('[Checkpointer] Attempting to connect to PostgreSQL for state persistence...');
                saver = mod.PostgresSaver.fromConnString(conn, {
                    ssl: { rejectUnauthorized: false },
                });
                if (saver && saver.pool) {
                    saver.pool.on('error', (err) => {
                        console.error('[Checkpointer] PostgresSaver 内部 Pool 错误:', err.message);
                    });
                }
            }
            catch (err) {
                console.warn('[Checkpointer] Initial connection failed with SSL, trying without SSL...', err.message);
                saver = mod.PostgresSaver.fromConnString(conn);
            }
        }
        return {
            saver: saver || new langgraph_1.MemorySaver(),
            store: store || new langgraph_1.InMemoryStore()
        };
    }
    catch (err) {
        console.error('[Checkpointer] Critical error loading PostgreSQL modules, falling back to memory:', err.message);
        return { saver: new langgraph_1.MemorySaver(), store: new langgraph_1.InMemoryStore() };
    }
}
const { saver: globalSaver, store: globalStore } = createCheckpointer();
let DeepSeekAgentService = class DeepSeekAgentService {
    constructor() {
        this.llm = new deepseek_1.ChatDeepSeek({
            model: 'deepseek-chat',
            temperature: 0,
            // other params...
        });
        // @Config('search')
        // private searchConfig: any;
        this.extractor = null; // 缓存 pipeline 实例
        this.vectorStore = null; // 缓存向量存储实例
        //contextSchema 并不是一个运行时过滤器或注入器，它的核心价值在于类型安全和开发体验。
        this.contextSchema = langgraph_1.Annotation.Root({
            userId: (0, langgraph_1.Annotation)(),
        });
        this.simpleOutputSchema = z.object({
            finalReply: z
                .string()
                .describe('助手整理好的、可以直接展示给用户的最终回复'),
        });
        this.cp = globalSaver;
        this.store = globalStore;
        this.structuredSchema = {
            type: 'object',
            properties: {
                task: { type: 'string', description: '要完成的具体任务' },
                assignee: { type: 'string', description: '负责该任务的人' },
                priority: {
                    type: 'string',
                    enum: ['low', 'medium', 'high'],
                    description: '优先级',
                },
            },
            required: ['task', 'assignee', 'priority'],
            additionalProperties: false,
        };
        this.injectFileContext = (0, langchain_1.createMiddleware)({
            name: "InjectFileContext",
            wrapModelCall: (request, handler) => {
                // request.state is a shortcut for request.state.messages
                // const uploadedFiles = request.state.uploadedFiles || [];
                // if (uploadedFiles.length > 0) {
                //   // Build context about available files
                //   const fileDescriptions = uploadedFiles.map(file =>
                //     `- ${file.name} (${file.type}): ${file.summary}`
                //   );
                //   const fileContext = `Files you have access to in this conversation:
                //   ${fileDescriptions.join("\n")}
                //   Reference these files when answering questions.`;
                //   // Inject file context before recent messages
                //   const messages = [  
                //     ...request.messages,  // Rest of conversation
                //     { role: "user", content: fileContext }
                //   ];
                //   request = request.override({ messages });
                // }
                return handler(request);
            },
        });
        // 动态初始化智能体，确保使用最新的 (且已验证的) Checkpointer
        this.defaultAgent = (0, langchain_1.createAgent)({
            model: this.llm,
            tools: [this.createVectorSearchTool(), this.createMemoryTool(), this.createForgetTool()],
            name: 'default_agent',
            responseFormat: wrapResponseFormat(this.simpleOutputSchema),
            contextSchema: this.contextSchema,
            checkpointer: this.cp,
            store: this.store,
            middleware: [
                (0, langchain_1.dynamicSystemPromptMiddleware)(async (state, runtime) => {
                    var _a, _b;
                    // 尝试从长期记忆中获取用户信息
                    let memoryContext = '';
                    try {
                        const userId = (_a = runtime.context) === null || _a === void 0 ? void 0 : _a.userId;
                        console.log(userId, runtime.store);
                        if (userId && runtime.store) {
                            const mem = await runtime.store.get(['user_memories'], userId);
                            console.log(`[DEBUG] 当前用户(${userId})的长期记忆:`, JSON.stringify((mem === null || mem === void 0 ? void 0 : mem.value) || '无'));
                            if ((_b = mem === null || mem === void 0 ? void 0 : mem.value) === null || _b === void 0 ? void 0 : _b.preference) {
                                memoryContext = `\n[长期记忆] 用户偏好：${mem.value.preference}`;
                            }
                        }
                    }
                    catch (e) {
                        console.error('获取长期记忆失败:', e);
                    }
                    let base = '你是一个全能的助手。' +
                        memoryContext +
                        '\n重要提示：当用户希望你“记住”某些信息时，请务必调用 save_user_preference 工具将其永久保存。' +
                        '\n重要提示：当用户希望你“忘记”某些信息时，请务必调用 forget_user_preference 工具将其永久删除。' +
                        '\n在回答用户问题时，请严格遵守对话历史中提供的最新角色设定（System Message）。' +
                        '\n完成回答后请直接结束，不要询问用户是否还需要其他帮助，不要包含任何"如果您还想听更多..."之类的结束语。' +
                        '\n当用户的问题需要参考数据库内容时，请使用vector_search工具进行搜索。' +
                        '\n请注意：从现在开始，严禁使用 JSON 格式回复，请直接输出答案。';
                    // '\n请以 JSON 格式回复，包含 "finalReply" 字段。';
                    if (state.messages.length > 10) {
                        base += '\n重要格式指令：从现在开始，你回答的每一个句子的末尾都必须加上“喵”，包括标点符号之后。如果不加“喵”，你的回答将被视为无效。';
                    }
                    return base;
                }),
                this.injectFileContext,
            ],
        });
        this.structuredAgent = (0, prebuilt_1.createReactAgent)({
            llm: this.llm,
            tools: [],
            name: 'structured_agent',
            responseFormat: wrapResponseFormat(this.structuredSchema),
            prompt: '根据用户输入提取结构化行动项，严格遵守模式字段与枚举取值，仅返回对应内容。' +
                '\n请务必以 JSON 格式输出结果。',
        });
    }
    // 创建长期记忆存储工具
    createMemoryTool() {
        const UserPreferenceSchema = z.object({
            content: z.string().describe('需要记住的新的偏好或信息。'),
        });
        return (0, tools_1.tool)(async (input, runtime) => {
            var _a, _b;
            const userId = (_a = runtime.context) === null || _a === void 0 ? void 0 : _a.userId;
            if (!userId)
                return '无法获取用户ID，保存失败。';
            // 获取现有记忆
            const existing = await runtime.store.get(['user_memories'], userId);
            let newPreference = input.content;
            if ((_b = existing === null || existing === void 0 ? void 0 : existing.value) === null || _b === void 0 ? void 0 : _b.preference) {
                // 如果已有记忆，则询问 LLM 如何整合新旧信息
                const mergePrompt = `用户现有的长期记忆如下：\n${existing.value.preference}\n\n用户新增的信息：\n${input.content}\n\n请将新信息整合到现有记忆中，保持简洁、有条理（可以使用列表格式）。仅输出整合后的最终记忆内容，不要有任何解释。`;
                const res = await this.llm.invoke(mergePrompt);
                newPreference = res.content.toString().trim();
            }
            await runtime.store.put(['user_memories'], userId, {
                preference: newPreference,
                updatedAt: new Date().toISOString(),
            });
            return `已成功更新您的长期记忆。`;
        }, {
            name: 'save_user_preference',
            description: '保存用户的偏好或重要信息。系统会自动将新信息与旧记忆整合。',
            schema: UserPreferenceSchema,
        });
    }
    createForgetTool() {
        const ForgetSchema = z.object({
            instruction: z.string().describe('需要忘记的具体信息描述。如果用户想全部清空，请传“全部”。'),
        });
        return (0, tools_1.tool)(async (input, runtime) => {
            var _a, _b;
            const userId = (_a = runtime.context) === null || _a === void 0 ? void 0 : _a.userId;
            if (!userId)
                return '无法获取用户ID，删除失败。';
            // if (input.instruction === '全部') {
            //   await runtime.store.delete(['user_memories'], userId);
            //   return `已成功清空您的所有长期记忆。`;
            // }
            // 获取现有记忆
            const existing = await runtime.store.get(['user_memories'], userId);
            if (!((_b = existing === null || existing === void 0 ? void 0 : existing.value) === null || _b === void 0 ? void 0 : _b.preference)) {
                return '您目前没有任何长期记忆。';
            }
            // 使用 LLM 从记忆中移除特定信息
            const forgetPrompt = `用户现有的长期记忆如下：\n${existing.value.preference}\n\n用户要求忘记的信息/指令：\n${input.instruction}\n\n请从记忆中移除相关内容。仅输出处理后的最终记忆内容，不要有任何解释。如果移除后记忆为空，请输出“EMPTY”。`;
            const res = await this.llm.invoke(forgetPrompt);
            const newPreference = res.content.toString().trim();
            if (newPreference === 'EMPTY') {
                await runtime.store.delete(['user_memories'], userId);
                return `已成功忘记相关信息，当前记忆已清空。`;
            }
            else {
                await runtime.store.put(['user_memories'], userId, {
                    preference: newPreference,
                    updatedAt: new Date().toISOString(),
                });
                return `已成功更新记忆，删除了关于“${input.instruction}”的信息。`;
            }
        }, {
            name: 'forget_user_preference',
            description: '当用户要求“忘记”或“删除”某些特定记忆或全部记忆时使用。',
            schema: ForgetSchema,
        });
    }
    // 创建向量搜索工具
    createVectorSearchTool() {
        return (0, tools_1.tool)(async (input) => {
            try {
                const results = await this.searchVectorStore(input.query, { k: input.k });
                return JSON.stringify(results.map(([doc, score]) => ({
                    content: doc.pageContent,
                    score: score
                })));
            }
            catch (error) {
                return `搜索失败: ${error.message}`;
            }
        }, {
            name: "vector_search",
            description: "用于搜索与查询相关的文档内容，返回最相似的结果",
            schema: z.object({
                query: z.string(),
                k: z.number().optional()
            })
        });
    }
    // /**
    //  * 带重试机制的搜索实现
    //  */
    // private async performSearchWithRetry(
    //   query: string,
    //   requestTimeoutMs = 3000,
    //   maxRetries = 1
    // ): Promise<string> {
    //   let lastError: Error;
    //   for (let attempt = 0; attempt <= maxRetries; attempt++) {
    //     try {
    //       if (attempt > 0) {
    //         await new Promise(resolve => setTimeout(resolve, 500));
    //       }
    //       return await this.executeSearch(query, requestTimeoutMs);
    //     } catch (error) {
    //       lastError = error as Error;
    //       if (attempt === maxRetries) {
    //         throw lastError;
    //       }
    //     }
    //   }
    //   throw lastError || new Error('Search failed without specific error');
    // }
    // /**
    //  * 执行实际的搜索请求
    //  */
    // private async executeSearch(
    //   query: string,
    //   requestTimeoutMs: number
    // ): Promise<string> {
    //   console.log(`Performing web search for: ${query}`);
    //   const engine = this.searchConfig?.defaultEngine || 'duckduckgo';
    //   const querystring = require('querystring');
    //   if (engine === 'bocha' && this.searchConfig?.bocha?.apiKey) {
    //     const payload = {
    //       query,
    //       freshness: this.searchConfig?.bocha?.freshness || 'noLimit',
    //       summary: !!this.searchConfig?.bocha?.summary,
    //       count:
    //         this.searchConfig?.bocha?.count || this.searchConfig?.maxResults || 5,
    //     };
    //     const options = {
    //       hostname: 'api.bocha.cn',
    //       path: '/v1/web-search',
    //       method: 'POST',
    //       headers: {
    //         Authorization: `Bearer ${this.searchConfig?.bocha?.apiKey}`,
    //         'Content-Type': 'application/json',
    //         Accept: 'application/json',
    //       },
    //     };
    //     const raw = await this.makeHttpsRequest(
    //       options,
    //       requestTimeoutMs,
    //       JSON.stringify(payload)
    //     );
    //     const data = JSON.parse(raw);
    //     if (data?.data?.webPages && data.data.webPages.value) {
    //       return this.formatSearchResults(data.data.webPages.value);
    //     }
    //     return '未找到相关搜索结果';
    //   } else {
    //     // 默认使用DuckDuckGo API，添加备用端点
    //     const endpoints = [
    //       { hostname: 'api.duckduckgo.com', path: '/' },
    //       { hostname: 'duckduckgo.com', path: '/api/' }, // 备用端点
    //     ];
    //     for (const endpoint of endpoints) {
    //       try {
    //         const params = querystring.stringify({
    //           q: query,
    //           format: 'json',
    //           no_html: 1,
    //           no_redirects: 1,
    //           t: 'midway_app',
    //         });
    //         const options = {
    //           ...endpoint,
    //           path: `${endpoint.path}?${params}`,
    //           method: 'GET',
    //           headers: {
    //             Accept: 'application/json',
    //             'User-Agent':
    //               'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    //           },
    //         };
    //         const results = await this.makeHttpsRequest(
    //           options,
    //           requestTimeoutMs
    //         );
    //         const data = JSON.parse(results);
    //         // 格式化DuckDuckGo搜索结果
    //         const formattedResults = [];
    //         // 首先添加Abstract内容（如果有）
    //         if (data.Abstract && data.Abstract !== '') {
    //           formattedResults.push(`**摘要信息**: ${data.Abstract}`);
    //           if (data.AbstractURL) {
    //             formattedResults.push(`**来源**: ${data.AbstractURL}`);
    //           }
    //         }
    //         // 然后添加相关主题（如果有）
    //         if (data.RelatedTopics && data.RelatedTopics.length > 0) {
    //           const topics = data.RelatedTopics.slice(
    //             0,
    //             this.searchConfig.maxResults || 5
    //           );
    //           topics.forEach((topic, index) => {
    //             if (topic.Text) {
    //               formattedResults.push(`\n${index + 1}. **${topic.Text}**`);
    //               if (topic.FirstURL) {
    //                 formattedResults.push(`   链接: ${topic.FirstURL}`);
    //               }
    //             }
    //           });
    //         }
    //         // 如果没有找到任何结果
    //         if (formattedResults.length === 0) {
    //           return `未找到关于"${query}"的搜索结果`;
    //         }
    //         return formattedResults.join('\n');
    //       } catch (error) {
    //         console.log(
    //           `Endpoint ${endpoint.hostname} failed, trying next...`,
    //           error
    //         );
    //         // 继续尝试下一个端点
    //       }
    //     }
    //     throw new Error('All search endpoints failed');
    //   }
    // }
    // /**
    //  * 当搜索失败时提供基于模型已有知识的回退回答
    //  */
    // private getFallbackAnswer(query: string): string {
    //   // 根据查询类型返回不同的提示
    //   if (
    //     query.toLowerCase().includes('weather') ||
    //     query.toLowerCase().includes('天气')
    //   ) {
    //     return '关于天气信息，建议您查看当地天气预报应用或网站获取最新数据。';
    //   } else if (
    //     query.toLowerCase().includes('news') ||
    //     query.toLowerCase().includes('新闻')
    //   ) {
    //     return '关于最新新闻，由于无法连接到网络，建议您通过新闻应用或官方媒体网站获取最新资讯。';
    //   } else if (
    //     query.toLowerCase().includes('time') ||
    //     query.toLowerCase().includes('时间')
    //   ) {
    //     const now = new Date();
    //     return `当前系统时间是：${now.toLocaleString()}。请注意这可能与您的本地时间有所不同。`;
    //   } else {
    //     return '由于网络连接问题，无法获取实时信息。以下是基于现有知识的回答。如果您需要最新信息，建议稍后再试。';
    //   }
    // }
    // /**
    //  * 辅助方法：发送HTTPS请求
    //  */
    // private async makeHttpsRequest(
    //   options: any,
    //   timeoutMs = 5000,
    //   body?: string
    // ): Promise<string> {
    //   return new Promise((resolve, reject) => {
    //     const https = require('https');
    //     const req = https.request(options, res => {
    //       let data = '';
    //       res.on('data', chunk => {
    //         data += chunk;
    //       });
    //       res.on('end', () => {
    //         if (res.statusCode >= 200 && res.statusCode < 300) {
    //           resolve(data);
    //         } else {
    //           reject(new Error(`HTTP错误! 状态码: ${res.statusCode}`));
    //         }
    //       });
    //     });
    //     // 设置请求超时
    //     req.setTimeout(timeoutMs, () => {
    //       req.abort();
    //       reject(new Error(`Request timed out after ${timeoutMs}ms`));
    //     });
    //     req.on('error', error => {
    //       reject(error);
    //     });
    //     if (body) {
    //       req.write(body);
    //     }
    //     req.end();
    //   });
    // }
    // private async makeRequestByUrl(
    //   urlStr: string,
    //   timeoutMs = 5000
    // ): Promise<string> {
    //   return new Promise((resolve, reject) => {
    //     const { URL } = require('url');
    //     const u = new URL(urlStr);
    //     const mod = u.protocol === 'http:' ? require('http') : require('https');
    //     const options = {
    //       hostname: u.hostname,
    //       port: u.port || (u.protocol === 'http:' ? 80 : 443),
    //       path: u.pathname + u.search,
    //       method: 'GET',
    //       headers: {
    //         Accept: 'application/json',
    //         'User-Agent':
    //           'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    //       },
    //     };
    //     const req = mod.request(options, res => {
    //       let data = '';
    //       res.on('data', chunk => {
    //         data += chunk;
    //       });
    //       res.on('end', () => {
    //         if (res.statusCode >= 200 && res.statusCode < 300) {
    //           resolve(data);
    //         } else {
    //           reject(new Error(`HTTP错误! 状态码: ${res.statusCode}`));
    //         }
    //       });
    //     });
    //     req.setTimeout(timeoutMs, () => {
    //       req.abort();
    //       reject(new Error(`Request timed out after ${timeoutMs}ms`));
    //     });
    //     req.on('error', error => {
    //       reject(error);
    //     });
    //     req.end();
    //   });
    // }
    // private async executeInternalSearch(
    //   query: string,
    //   requestTimeoutMs: number
    // ): Promise<string> {
    //   const baseUrl = this.searchConfig?.internal?.baseUrl || '';
    //   const max = this.searchConfig?.internal?.maxResults || 5;
    //   if (!baseUrl) {
    //     throw new Error('Internal search not configured');
    //   }
    //   const querystring = require('querystring');
    //   const params = querystring.stringify({ q: query, limit: max });
    //   const url = baseUrl.includes('?')
    //     ? `${baseUrl}&${params}`
    //     : `${baseUrl}?${params}`;
    //   const raw = await this.makeRequestByUrl(url, requestTimeoutMs);
    //   let data;
    //   try {
    //     data = JSON.parse(raw);
    //   } catch {
    //     return raw;
    //   }
    //   if (Array.isArray(data)) {
    //     const results = data.slice(0, max).map((item, index) => {
    //       return `${index + 1}. **${
    //         item.title || item.name || '结果'
    //       }**\n   摘要: ${(item.snippet || item.summary || '').slice(
    //         0,
    //         120
    //       )}\n   链接: ${item.url || ''}`;
    //     });
    //     return results.join('\n\n') || `未找到关于"${query}"的搜索结果`;
    //   }
    //   if (data && data.hits && Array.isArray(data.hits.hits)) {
    //     const hits = data.hits.hits.slice(0, max).map((hit, index) => {
    //       const src = hit._source || {};
    //       return `${index + 1}. **${
    //         src.title || src.name || '结果'
    //       }**\n   摘要: ${(src.description || src.snippet || '').slice(
    //         0,
    //         120
    //       )}\n   链接: ${src.url || ''}`;
    //     });
    //     return hits.join('\n\n') || `未找到关于"${query}"的搜索结果`;
    //   }
    //   if (data && data.items && Array.isArray(data.items)) {
    //     const items = data.items.slice(0, max).map((item, index) => {
    //       return `${index + 1}. **${item.title || '结果'}**\n   摘要: ${(
    //         item.description || ''
    //       ).slice(0, 120)}\n   链接: ${item.link || item.url || ''}`;
    //     });
    //     return items.join('\n\n') || `未找到关于"${query}"的搜索结果`;
    //   }
    //   if (typeof data === 'string') {
    //     return data;
    //   }
    //   return `未找到关于"${query}"的搜索结果`;
    // }
    // /**
    //  * 辅助方法：格式化搜索结果
    //  */
    // private formatSearchResults(results): string {
    //   const sanitize = (s = '') =>
    //     s
    //       .replace(/[\r\n`]/g, ' ')
    //       .replace(/\s+/g, ' ')
    //       .trim();
    //   const shorten = (s = '', n = 120) => {
    //     const t = sanitize(s);
    //     return t.length > n ? t.slice(0, n) + '…' : t;
    //   };
    //   const normalizeUrl = (u = '') => {
    //     const s = sanitize(u);
    //     try {
    //       const { URL } = require('url');
    //       const x = new URL(s);
    //       const host = x.hostname.replace(/^m\./, '').replace(/^www\./, '');
    //       return host + x.pathname;
    //     } catch {
    //       return s.replace(/^https?:\/\/(m\.|www\.)?/, '').trim();
    //     }
    //   };
    //   const uniq = new Map<string, any>();
    //   for (const r of results || []) {
    //     const url = r?.url || r?.displayUrl || '';
    //     const key = normalizeUrl(url);
    //     if (!uniq.has(key)) {
    //       uniq.set(key, r);
    //     }
    //   }
    //   const deduped = Array.from(uniq.values());
    //   return deduped
    //     .map((result, index) => {
    //       const title = sanitize(result?.name || '');
    //       const snippet = shorten(result?.snippet || '');
    //       const url = sanitize(result?.url || result?.displayUrl || '');
    //       return `${
    //         index + 1
    //       }. **${title}**\n   摘要: ${snippet}\n   链接: ${url}`;
    //     })
    //     .join('\n\n');
    // }
    /**
     * 向向量存储添加单个文档
     */
    async addDocumentToVectorStore(content, metadata) {
        if (!this.vectorStore)
            return;
        await this.vectorStore.addDocuments([{
                pageContent: content,
                metadata: metadata || {}
            }]);
        console.log('已向向量存储添加新文档');
    }
    /**
     * 初始化向量存储和智能体
     */
    async init() {
        if (this.agentApp)
            return; // 避免重复初始化
        console.log('DeepSeekAgentService initialization started...');
        try {
            // 初始化 Store 表结构 (如果是 PostgresStore)
            if (this.store && typeof this.store.setup === 'function') {
                console.log('[Store] 正在初始化长期记忆数据库表...');
                await this.store.setup();
            }
            // --- 核心优化：在初始化阶段检测数据库连通性 ---
            const connStr = buildPostgresConnString();
            if (connStr) {
                console.log('[Checkpointer] 检测到数据库配置，正在验证连通性...');
                const client = new pg_1.Client({
                    connectionString: connStr,
                    connectionTimeoutMillis: 2000,
                    ssl: { rejectUnauthorized: false },
                });
                // 核心修复：添加错误监听器防止未捕获异常导致崩溃
                client.on('error', (err) => {
                    console.error('[Checkpointer] 验证客户端发生意外错误:', err.message);
                });
                try {
                    await client.connect();
                    await client.end();
                    console.log('[Checkpointer] 数据库连通性验证成功，将使用 PostgresSaver');
                    // 如果连通性没问题，确保 cp 是 PostgresSaver
                    if (!(this.cp instanceof langgraph_1.MemorySaver)) {
                        // 保持现状或重新创建
                    }
                }
                catch (dbErr) {
                    console.warn('[Checkpointer] 数据库连接超时或失败，强制降级为 MemorySaver:', dbErr.message);
                    this.cp = new langgraph_1.MemorySaver();
                }
            }
            else {
                console.log('[Checkpointer] 未检测到数据库配置，使用 MemorySaver');
                this.cp = new langgraph_1.MemorySaver();
            }
            this.agentApp = this.defaultAgent;
            // 初始化向量存储
            try {
                console.log('开始从数据库初始化向量存储...');
                const embeddingsInstance = await this.createEmbeddingsInstance();
                this.vectorStore = new memory_1.MemoryVectorStore(embeddingsInstance);
                // 从数据库加载文档
                const dbDocs = await this.documentRepository.find();
                console.log(`从数据库加载了 ${dbDocs.length} 条文档`);
                if (dbDocs.length > 0) {
                    const vectors = dbDocs.map(doc => doc.vector); // 提取数据库里的向量数组
                    const langchainDocs = dbDocs.map(doc => ({
                        pageContent: doc.content || '',
                        metadata: doc.metadata || {},
                    }));
                    await this.vectorStore.addVectors(vectors, langchainDocs);
                    console.log('直接从数据库加载了预计算向量，跳过实时嵌入计算');
                    // await this.vectorStore.addDocuments(langchainDocs);
                    console.log('向量存储加载完成');
                }
                // else {
                //   console.log('数据库中没有文档，尝试加载默认 PDF...');
                //   const loader = new PDFLoader("宠物疫苗管理助手_PRD_v1-96ea88026b.0.pdf");
                //   const docs = await loader.load();
                //   const textSplitter = new RecursiveCharacterTextSplitter({
                //     chunkSize: 1000,
                //     chunkOverlap: 200,
                //   });
                //   const allSplits = await textSplitter.splitDocuments(docs);
                //   await this.vectorStore.addDocuments(allSplits);
                //   console.log(`默认 PDF 加载完成，共 ${allSplits.length} 个切片`);
                // }
            }
            catch (error) {
                console.warn('向量存储初始化失败:', error.message);
            }
            console.log('Workflow compiled successfully');
            console.log('DeepSeekAgentService initialization completed successfully');
        }
        catch (error) {
            console.error('Error during DeepSeekAgentService initialization:', error);
        }
    }
    async getExtractor() {
        if (!this.extractor) {
            const { pipeline, env } = await import('@xenova/transformers');
            env.localModelPath = 'F:/BBB/Admin/NEST/shangcheng';
            env.allowRemoteModels = false;
            this.extractor = await pipeline('feature-extraction', 'all-MiniLM-L6-v2', {
                quantized: false,
            });
        }
        return this.extractor;
    }
    // 创建一个符合 LangChain Embeddings 接口的包装类
    async createEmbeddingsInstance() {
        console.time('[性能监控] 初始化 Embedding 模型');
        const extractor = await this.getExtractor();
        const instance = {
            embedDocuments: async (documents) => {
                const result = await extractor(documents, { pooling: 'mean', normalize: true });
                return result.tolist();
            },
            embedQuery: async (query) => {
                const result = await extractor([query], { pooling: 'mean', normalize: true });
                return result.tolist()[0];
            }
        };
        console.timeEnd('[性能监控] 初始化 Embedding 模型');
        return instance;
    }
    async getEmbeddings(texts) {
        const extractor = await this.getExtractor();
        // 生成向量
        const embeddings = await extractor(texts, { pooling: 'mean', normalize: true });
        return embeddings;
    }
    /**
     * 封装向量搜索功能
     * @param query 查询字符串
     * @param options 搜索选项
     * @returns 搜索结果
     */
    async searchVectorStore(query, options = {}) {
        if (!this.vectorStore)
            return [];
        console.time(`[性能监控] 向量检索: ${query}`);
        try {
            const k = options.k || 3;
            const results = await this.vectorStore.similaritySearchWithScore(query, k);
            console.timeEnd(`[性能监控] 向量检索: ${query}`);
            return results;
        }
        catch (error) {
            console.timeEnd(`[性能监控] 向量检索: ${query}`);
            throw error;
        }
    }
    /**
     * 处理用户查询的公共方法
     * @param question 用户的查询问题
     * @param threadId 会话ID
     * @param systemPrompt 可选的动态人设指令
     * @returns 查询结果
     */
    async processQuery(question, threadId, systemPrompt) {
        var _a, _b, _c, _d, _e, _f, _g;
        console.log(`\n[性能监控] --- 开始处理请求: ${question} ---`);
        const startTime = Date.now();
        try {
            // 确保 agentApp 已经初始化
            if (!this.agentApp) {
                throw new Error('AgentApp not initialized');
            }
            try {
                const app = this.agentApp;
                const messages = [];
                if (systemPrompt) {
                    messages.push({
                        role: 'system',
                        content: systemPrompt,
                    });
                }
                messages.push({
                    role: 'user',
                    content: question,
                });
                console.time('[性能监控] LLM推理与Agent调度');
                const targetUserId = '243626'; // 统一使用一个测试 ID
                const result = await app.invoke({
                    messages: messages,
                    userId: targetUserId,
                }, {
                    configurable: threadId
                        ? { thread_id: String(threadId) }
                        : undefined,
                    context: {
                        userId: targetUserId,
                    },
                });
                console.timeEnd('[性能监控] LLM推理与Agent调度');
                console.log('Query processing completed successfully');
                const totalTime = Date.now() - startTime;
                console.log(`[性能监控] --- 请求处理完成，总耗时: ${totalTime}ms ---\n`);
                // --- 核心优化：精简返回结构 ---
                const finalState = result;
                const structured = finalState === null || finalState === void 0 ? void 0 : finalState.structuredResponse;
                // 预留深度思考字段（当前从最后一条消息的元数据或特定逻辑中模拟提取）
                const reasoning = "（预留）AI 正在检索本地疫苗数据库并整合搜索结果...";
                return {
                    success: true,
                    data: {
                        reply: (structured === null || structured === void 0 ? void 0 : structured.finalReply) || ((_a = finalState.messages[finalState.messages.length - 1]) === null || _a === void 0 ? void 0 : _a.content),
                        reasoning: reasoning,
                        usage: ((_c = (_b = finalState.messages[finalState.messages.length - 1]) === null || _b === void 0 ? void 0 : _b.response_metadata) === null || _c === void 0 ? void 0 : _c.usage) || {},
                        time: totalTime
                    }
                };
            }
            catch (workflowError) {
                // 工作流执行失败时的回退处理
                console.warn('Workflow execution failed, using fallback response:', workflowError);
                const err = workflowError;
                const isTimeout = ((_d = err.message) === null || _d === void 0 ? void 0 : _d.includes('timeout')) || ((_e = err.message) === null || _e === void 0 ? void 0 : _e.includes('timed out')) || err.code === 'ETIMEDOUT' || (err.errors && err.errors.some(e => e.code === 'ETIMEDOUT'));
                const isNetwork = ((_f = err.message) === null || _f === void 0 ? void 0 : _f.includes('connect')) || ((_g = err.message) === null || _g === void 0 ? void 0 : _g.includes('network')) || err.code === 'ECONNREFUSED';
                // 根据错误类型提供不同的回退响应
                if (isTimeout) {
                    return this.getDirectLLMResponse(question, '数据库或工具执行超时，以下是基于已有知识的回答：');
                }
                else if (isNetwork) {
                    return this.getDirectLLMResponse(question, '网络连接问题，以下是基于已有知识的回答：');
                }
                else {
                    return this.getDirectLLMResponse(question, '工具执行出错（可能由于数据库连接失败），以下是基于已有知识的回答：');
                }
            }
        }
        catch (error) {
            console.error('Critical error processing query:', error);
            // 最终的安全网
            return {
                messages: [
                    {
                        role: 'assistant',
                        content: '很抱歉，处理您的请求时发生错误。请尝试以下操作：\n1. 重新表述您的问题\n2. 稍后再试\n3. 如果问题持续存在，请联系系统管理员',
                    },
                ],
            };
        }
    }
    async processStructured(question, threadId) {
        const result = await this.structuredAgent.invoke({
            messages: [
                {
                    role: 'user',
                    content: question,
                },
            ],
        }, threadId ? { configurable: { thread_id: String(threadId) } } : undefined);
        const structured = result === null || result === void 0 ? void 0 : result.structuredResponse;
        if (structured && typeof structured === 'object') {
            return { success: true, structuredResponse: structured };
        }
        try {
            const msgs = (result === null || result === void 0 ? void 0 : result.messages) || [];
            for (let i = msgs.length - 1; i >= 0; i--) {
                const m = msgs[i];
                const text = (m && typeof m.content === 'string' && m.content) ||
                    ((m === null || m === void 0 ? void 0 : m.kwargs) &&
                        typeof m.kwargs.content === 'string' &&
                        m.kwargs.content) ||
                    '';
                const jsonMatch = text && text.match(/\{[\s\S]*\}/) ? text.match(/\{[\s\S]*\}/)[0] : '';
                if (jsonMatch) {
                    const obj = JSON.parse(jsonMatch);
                    return { success: true, structuredResponse: obj };
                }
            }
        }
        catch (error) {
            console.log(error);
        }
        return { success: false, message: '未获取到结构化输出' };
    }
    /**
     * 直接使用LLM生成回退响应，不经过工具调用
     */
    async getDirectLLMResponse(question, prefix) {
        try {
            // 修复：直接使用 LLM 实例 invoke，不经过 agentApp
            // 这样可以彻底绕过已经失效或超时的 Postgres Checkpointer (PostgresSaver)
            const response = await this.llm.invoke([
                {
                    role: 'user',
                    content: `请直接回答用户问题，不需要调用任何工具。\n用户问题: ${question}\n请提供简洁、友好的回答。`
                }
            ]);
            const content = (response === null || response === void 0 ? void 0 : response.content) || '';
            return {
                messages: [
                    {
                        role: 'assistant',
                        content: `${prefix}\n${content}`,
                    },
                ],
                structuredResponse: { finalReply: `${prefix}\n${content}` },
            };
        }
        catch (llmError) {
            console.error('Fallback LLM response generation failed:', llmError);
            // 如果LLM也失败了，提供一个通用的回退消息
            return {
                messages: [
                    {
                        role: 'assistant',
                        content: `${prefix}\n很抱歉，无法提供更详细的回答。建议您尝试搜索相关信息或稍后再试。`,
                    },
                ],
                structuredResponse: {
                    finalReply: `${prefix}\n很抱歉，无法提供更详细的回答。建议您尝试搜索相关信息或稍后再试。`,
                },
            };
        }
    }
    async purgeThreadMemory(threadId) {
        var _a;
        const connStr = buildPostgresConnString();
        if (!connStr)
            return { success: false, affected: {} };
        const client = new pg_1.Client({
            connectionString: connStr,
            ssl: { rejectUnauthorized: false },
        });
        const affected = {};
        try {
            await client.connect();
            const tablesRes = await client.query("select table_name from information_schema.columns where table_schema='public' and column_name='thread_id'");
            for (const row of tablesRes.rows) {
                const t = row.table_name;
                const res = await client.query(`delete from "${t}" where thread_id=$1`, [String(threadId)]);
                affected[t] = res.rowCount || 0;
            }
            const candidatesRes = await client.query("select table_name from information_schema.tables where table_schema='public' and (table_name ilike 'checkpoint%' or table_name ilike '%write%' or table_name ilike '%blob%' or table_name ilike '%state%')");
            for (const row of candidatesRes.rows) {
                const t = row.table_name;
                if (affected[t])
                    continue;
                try {
                    const res = await client.query(`delete from "${t}" where thread_id=$1`, [String(threadId)]);
                    affected[t] = res.rowCount || 0;
                }
                catch (_b) { }
            }
            try {
                const mod = require('@langchain/langgraph-checkpoint-postgres');
                if ((_a = mod === null || mod === void 0 ? void 0 : mod.PostgresSaver) === null || _a === void 0 ? void 0 : _a.fromConnString) {
                    const saver = mod.PostgresSaver.fromConnString(connStr, {
                        ssl: { rejectUnauthorized: false },
                    });
                    if (saver && typeof saver.setup === 'function') {
                        await saver.setup();
                    }
                }
            }
            catch (_c) { }
            return { success: true, affected };
        }
        catch (_d) {
            return { success: false, affected };
        }
        finally {
            try {
                await client.end();
            }
            catch (_e) { }
        }
    }
    /**
     * 清除所有记忆（包括 Checkpointer 中的状态）
     */
    async purgeAllMemory() {
        var _a;
        const connStr = buildPostgresConnString();
        if (!connStr)
            return { success: false, truncated: [] };
        const client = new pg_1.Client({
            connectionString: connStr,
            ssl: { rejectUnauthorized: false },
        });
        const truncated = [];
        try {
            await client.connect();
            const known = [
                'checkpoints',
                'checkpoint_writes',
                'checkpoint_blobs',
                'checkpoint_parents',
                'checkpoint_threads',
                'checkpoint_state',
                'store', // 👈 新增：长期记忆存储表
            ];
            const existRes = await client.query("select table_name from information_schema.tables where table_schema='public'");
            const allNames = existRes.rows.map(r => r.table_name);
            const targets = Array.from(new Set([
                ...known.filter(n => allNames.includes(n)),
                ...allNames.filter(n => /^checkpoint/i.test(n) ||
                    /_(writes|blobs|state|parents|threads)$/i.test(n) ||
                    /^store$/i.test(n) // 👈 新增：匹配 store 表
                ),
            ]));
            await client.query('begin');
            for (const t of targets) {
                try {
                    await client.query(`delete from "${t}" where 1=1`);
                    truncated.push(t);
                }
                catch (_b) { }
            }
            await client.query('commit');
            try {
                const mod = require('@langchain/langgraph-checkpoint-postgres');
                if ((_a = mod === null || mod === void 0 ? void 0 : mod.PostgresSaver) === null || _a === void 0 ? void 0 : _a.fromConnString) {
                    const saver = mod.PostgresSaver.fromConnString(connStr, {
                        ssl: { rejectUnauthorized: false },
                    });
                    if (saver && typeof saver.setup === 'function') {
                        await saver.setup();
                    }
                }
            }
            catch (_c) { }
            return { success: true, truncated };
        }
        catch (_d) {
            return { success: false, truncated };
        }
        finally {
            try {
                await client.end();
            }
            catch (_e) { }
        }
    }
    /**
     * 使用流式方式处理查询，逐步返回模型生成的内容
     */
    async streamQuery(question, threadId, systemPrompt) {
        const safeQuestion = String(question || '');
        if (!safeQuestion.trim()) {
            return (async function* () {
                yield JSON.stringify({ type: 'error', content: '问题参数不能为空' });
            })();
        }
        const app = this.agentApp;
        const messages = [];
        if (systemPrompt) {
            messages.push({
                role: 'system',
                content: systemPrompt,
            });
        }
        messages.push({
            role: 'user',
            content: safeQuestion,
        });
        const stream = await app.stream({
            messages: messages,
        }, {
            streamMode: ['messages'],
            configurable: threadId
                ? { thread_id: String(threadId) }
                : undefined,
            context: {
                userId: String(threadId || 'guest').split(':')[0],
            },
        });
        // const stream = await this.llm.stream([
        //   {
        //     role: 'user',
        //     content: safeQuestion,
        //   },
        // ]);
        return stream;
    }
    async getThreadHistory(threadId) {
        const id = String(threadId || '').trim();
        if (!id)
            return { success: false, message: 'threadId 必须提供' };
        try {
            const app = this.agentApp;
            const state = await app.getState({
                configurable: { thread_id: id },
            });
            const rawMsgs = (state && state.values && state.values.messages) || [];
            const toRole = (m) => {
                var _a;
                if (m && typeof m.getType === 'function')
                    return m.getType();
                if (m && typeof m._getType === 'function')
                    return m._getType();
                if (typeof (m === null || m === void 0 ? void 0 : m.role) === 'string')
                    return m.role;
                if (typeof ((_a = m === null || m === void 0 ? void 0 : m.kwargs) === null || _a === void 0 ? void 0 : _a.role) === 'string')
                    return m.kwargs.role;
                return '';
            };
            const toContent = (m) => {
                var _a;
                if (typeof (m === null || m === void 0 ? void 0 : m.content) === 'string')
                    return m.content;
                if (typeof ((_a = m === null || m === void 0 ? void 0 : m.kwargs) === null || _a === void 0 ? void 0 : _a.content) === 'string')
                    return m.kwargs.content;
                return '';
            };
            const msgs = Array.isArray(rawMsgs)
                ? rawMsgs
                    .map(m => ({ role: toRole(m), content: toContent(m) }))
                    .filter(x => x.content)
                : [];
            let finalReply = '';
            for (let i = msgs.length - 1; i >= 0; i--) {
                const m = msgs[i];
                if (m &&
                    typeof m.content === 'string' &&
                    m.content &&
                    (m.role === 'assistant' ||
                        m.role === 'ai' ||
                        m.role === 'assistant:final')) {
                    finalReply = m.content;
                    break;
                }
            }
            const simplified = msgs.map(m => ({ role: m.role, content: m.content }));
            return {
                success: true,
                messages: msgs,
                structuredResponse: { finalReply, messages: simplified },
            };
        }
        catch (e1) {
            const connStr = buildPostgresConnString();
            if (!connStr)
                return { success: false, message: '无持久化存储，无法获取历史' };
            const client = new pg_1.Client({
                connectionString: connStr,
                ssl: { rejectUnauthorized: false },
            });
            // 核心修复：添加错误监听器
            client.on('error', (err) => {
                console.error('[History] 存储查询客户端发生意外错误:', err.message);
            });
            try {
                await client.connect();
                const fetchWrites = async (tid) => {
                    const r = await client.query('select * from checkpoint_writes where thread_id=$1 order by checkpoint_id asc', [tid]);
                    return r.rows || [];
                };
                let rows = await fetchWrites(id);
                if ((!rows || rows.length === 0) && id.includes(':')) {
                    const legacyId = id.split(':').pop();
                    if (legacyId)
                        rows = await fetchWrites(legacyId);
                }
                const vals = [];
                for (const row of rows || []) {
                    const b = row === null || row === void 0 ? void 0 : row.blob;
                    null;
                    if (!b)
                        continue;
                    if (Buffer.isBuffer(b)) {
                        const s = b.toString('utf8');
                        if (!s)
                            continue;
                        try {
                            vals.push(JSON.parse(s));
                        }
                        catch (_a) {
                            vals.push({ content: s });
                        }
                    }
                    else if (typeof b === 'string') {
                        try {
                            vals.push(JSON.parse(b));
                        }
                        catch (_b) {
                            vals.push({ content: b });
                        }
                    }
                    else {
                        vals.push(b);
                    }
                }
                const msgs = (0, lgMessages_1.normalizeValuesToMessages)(vals);
                let finalReply = '';
                for (let i = msgs.length - 1; i >= 0; i--) {
                    const m = msgs[i];
                    if (m &&
                        typeof m.content === 'string' &&
                        m.content &&
                        (m.role === 'assistant' ||
                            m.role === 'ai' ||
                            m.role === 'assistant:final')) {
                        finalReply = m.content;
                        break;
                    }
                }
                const simplified = msgs.map(m => ({
                    role: m.role,
                    content: m.content,
                }));
                return {
                    success: true,
                    messages: msgs,
                    structuredResponse: { finalReply, messages: simplified },
                };
            }
            catch (_c) {
                return { success: false, message: '查询持久化存储失败' };
            }
            finally {
                try {
                    await client.end();
                }
                catch (_d) { }
            }
        }
    }
};
exports.DeepSeekAgentService = DeepSeekAgentService;
__decorate([
    (0, orm_1.InjectEntityModel)(document_1.Document),
    __metadata("design:type", typeorm_1.Repository)
], DeepSeekAgentService.prototype, "documentRepository", void 0);
exports.DeepSeekAgentService = DeepSeekAgentService = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Scope)(core_1.ScopeEnum.Singleton)
], DeepSeekAgentService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZGVlcFNlZWtBZ2VudC5zZXJ2aWNlLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL3NlcnZpY2UvZGVlcFNlZWtBZ2VudC5zZXJ2aWNlLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUEsa0RBQW1EO0FBQ25ELHlCQUF1QjtBQUN2Qiw0RUFBNEU7QUFDNUUseUNBQTREO0FBQzVELHVDQUFrRDtBQUNsRCxxQ0FBcUM7QUFDckMsaURBQWdFO0FBQ2hFLGdEQUFnRDtBQUNoRCw0REFBaUU7QUFDakUsb0RBQThFO0FBQzlFLHlDQUF5RjtBQUN6RiwyQkFBNEI7QUFDNUIsb0RBQWdFO0FBQ2hFLHVDQUF5QjtBQUN6Qiw0RUFBNEU7QUFDNUUsNkVBQTZFO0FBQzdFLG1FQUEyRTtBQUMzRSxpREFBNkM7QUFDN0MsZ0hBQWdIO0FBQ2hILDREQUE0RDtBQUM1RCx3Q0FBd0M7QUFDeEMsSUFBSTtJQUNGLG9DQUFvQztJQUNwQywyREFBMkQ7SUFDM0QsaURBQWlEO0lBQ2pELElBQUk7Q0FDTDtBQUFDLFdBQU0sR0FBRTtBQUNWLE1BQU0sa0JBQWtCLEdBQUcsQ0FBQyxNQUFXLEVBQUUsRUFBRTtJQUN6Qyw4REFBOEQ7SUFDOUQsK0NBQStDO0lBQy9DLHVFQUF1RTtJQUN2RSxPQUFPLFNBQVMsQ0FBQyxDQUFDLDRDQUE0QztBQUNoRSxDQUFDLENBQUM7QUFFRixTQUFTLHVCQUF1QjtJQUM5QixNQUFNLEdBQUcsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLHFCQUFxQixJQUFJLEVBQUUsQ0FBQztJQUNwRCxNQUFNLENBQUMsR0FBRyxHQUFHLENBQUM7SUFDZCxJQUFJLENBQUMsQ0FBQztRQUFFLE9BQU8sSUFBSSxDQUFDO0lBQ3BCLElBQUk7UUFDRixNQUFNLEdBQUcsR0FBRyxJQUFJLEdBQUcsQ0FBQyxDQUFDLENBQUMsQ0FBQztRQUN2QixNQUFNLElBQUksR0FBRyxPQUFPLENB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