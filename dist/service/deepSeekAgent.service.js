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
const langgraph_supervisor_1 = require("@langchain/langgraph-supervisor");
const langgraph_1 = require("@langchain/langgraph");
const pg_1 = require("pg");
const lgMessages_1 = require("../utils/lgMessages");
const z = __importStar(require("zod"));
// import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
// import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
const memory_1 = require("@langchain/classic/vectorstores/memory");
const tools_1 = require("@langchain/core/tools");
// import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/huggingface_transformers";
// import { InferenceClient } from "@huggingface/inference";
let providerStrategyWrap = null;
try {
    const mod = require('langchain');
    if (mod && typeof mod.providerStrategy === 'function') {
        providerStrategyWrap = mod.providerStrategy;
    }
}
catch (_a) { }
const wrapResponseFormat = (schema) => providerStrategyWrap ? providerStrategyWrap(schema) : schema;
function buildPostgresConnString() {
    const raw = process.env.SPRING_DATASOURCE_URL || '';
    const u = raw;
    if (!u)
        return null;
    try {
        const url = new URL(u);
        const user = process.env.SPRING_DATASOURCE_USERNAME || '';
        const pass = process.env.SPRING_DATASOURCE_PASSWORD || '';
        const host = url.hostname;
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
    if (!conn)
        return new langgraph_1.MemorySaver();
    try {
        const mod = require('@langchain/langgraph-checkpoint-postgres');
        let saver = null;
        if (mod &&
            mod.PostgresSaver &&
            typeof mod.PostgresSaver.fromConnString === 'function') {
            try {
                saver = mod.PostgresSaver.fromConnString(conn, {
                    ssl: { rejectUnauthorized: false },
                });
            }
            catch (err) {
                saver = mod.PostgresSaver.fromConnString(conn);
            }
        }
        return saver || new langgraph_1.MemorySaver();
    }
    catch (err) {
        console.log(1123414, err);
        return new langgraph_1.MemorySaver();
    }
}
const checkpointer = createCheckpointer();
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
        this.simpleOutputSchema = z.object({
            finalReply: z
                .string()
                .describe('助手整理好的、可以直接展示给用户的最终回复'),
        });
        this.cp = checkpointer;
        // // 创建外部搜索工具
        // private webSearch = tool(
        //   async (args: { query: string }) => {
        //     const { query } = args;
        //     try {
        //       return await this.performSearchWithRetry(query);
        //     } catch (error) {
        //       const errorMessage = error instanceof Error ? error.message : String(error);
        //       return `搜索发生错误：${errorMessage}。以下是基于已有知识的回答：${this.getFallbackAnswer(query)}`;
        //     }
        //   },
        //   {
        //     name: 'web_search',
        //     description: 'Search the internet for current information, news, and general knowledge.',
        //     schema: z.object({
        //       query: z.string().describe('The search query string'),
        //     }),
        //   }
        // );
        // // 创建内部搜索工具
        // private internalSearch = tool(
        //   async (args: { query: string }) => {
        //     const { query } = args;
        //     try {
        //       const timeout = this.searchConfig?.internal?.timeoutMs || 3000;
        //       const timeoutPromise = new Promise<string>((_, reject) => {
        //         setTimeout(
        //           () => reject(new Error('Search request timed out')),
        //           timeout
        //         );
        //       });
        //       const searchPromise = this.executeInternalSearch(query, timeout);
        //       return await Promise.race([searchPromise, timeoutPromise]);
        //     } catch (error) {
        //       const errorMessage = error instanceof Error ? error.message : String(error);
        //       return `搜索发生错误：${errorMessage}。以下是基于已有知识的回答：${this.getFallbackAnswer(query)}`;
        //     }
        //   },
        //   {
        //     name: 'internal_search',
        //     description: 'Search the intranet for information.',
        //     schema: z.object({
        //       query: z.string().describe('The search query string'),
        //     }),
        //   }
        // );
        this.defaultAgent = (0, prebuilt_1.createReactAgent)({
            llm: this.llm,
            tools: [this.createVectorSearchTool()],
            name: 'default_agent',
            responseFormat: wrapResponseFormat(this.simpleOutputSchema),
            prompt: '你是一个全能的助手。' +
                '\n重要提示：在回答用户问题时，请严格遵守对话历史中提供的最新角色设定（System Message）。' +
                '\n完成回答后请直接结束，不要询问用户是否还需要其他帮助，不要包含任何"如果您还想听更多..."之类的结束语。' +
                '\n当用户的问题需要参考文档内容时，请使用vector_search工具进行搜索。',
        });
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
        this.structuredAgent = (0, prebuilt_1.createReactAgent)({
            //结构化输出智能体
            llm: this.llm,
            tools: [],
            name: 'structured_agent',
            responseFormat: wrapResponseFormat(this.structuredSchema),
            prompt: '根据用户输入提取结构化行动项，严格遵守模式字段与枚举取值，仅返回对应内容。',
        });
        // private researchAgent = createReactAgent({
        //   llm: this.llm,
        //   tools: [this.webSearch, this.internalSearch],
        //   name: 'research_expert',
        //   prompt:
        //     'You are a versatile and helpful assistant that can respond to ANY type of request. Your capabilities include:\n\n' +
        //     '1. Research and current events: Provide detailed information on topics, recent developments, and news.\n' +
        //     '2. Common knowledge questions: Answer general knowledge questions about various subjects.\n' +
        //     '3. Jokes and entertainment: Create lighthearted jokes and entertainment content.\n' +
        //     '4. Information queries and summaries: Search for specific information and provide concise summaries.\n' +
        //     '5. General conversations and questions: Engage in dialogue and respond to any other type of query.\n\n' +
        //     'For jokes and general conversations, generate responses directly. For factual information, consider using the web search tool when appropriate. Always provide helpful, informative, and relevant responses to every request without refusing to assist.\n\n'
        // });
        this.workflow = (0, langgraph_supervisor_1.createSupervisor)({
            agents: [this.defaultAgent],
            llm: this.llm,
            prompt: '你是一个严格的代理调度器。你的职责仅限于管理子智能体。' +
                '\n1. 你严禁作为“助手”与用户直接对话。' +
                '\n2. 你不具备任何情感、问候语或总结能力。' +
                '\n3. 当子智能体（如 default_agent）返回结果后，你必须**直接结束对话**。' +
                '\n4. 如果你必须生成回复，你必须**逐字复制**子智能体的原始回答，严禁添加任何前缀、后缀、总结、评价或问候语（例如：绝对不能说“刚才为您讲了...”、“如果您还想...”）。' +
                '\n5. 你的角色是透明的，用户不应该感知到你的存在。',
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
        if (this.supervisorApp)
            return; // 避免重复初始化
        console.log('DeepSeekAgentService initialization started...');
        // const loader = new PDFLoader("宠物疫苗管理助手_PRD_v1-96ea88026b.0.pdf");
        // const docs = await loader.load();
        // const textSplitter = new RecursiveCharacterTextSplitter({
        //   chunkSize: 1000,
        //   chunkOverlap: 200,
        // });
        // const allSplits = await textSplitter.splitDocuments(docs);
        // console.log(allSplits.length);
        try {
            if (this.cp && typeof this.cp.setup === 'function') {
                await this.cp.setup();
            }
            // 确保workflow已经初始化
            if (!this.workflow) {
                console.error('Workflow not initialized');
                return;
            }
            const app = this.workflow.compile({ checkpointer: this.cp });
            this.supervisorApp = app;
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
        const extractor = await this.getExtractor();
        return {
            embedDocuments: async (documents) => {
                const result = await extractor(documents, { pooling: 'mean', normalize: true });
                return result.tolist();
            },
            embedQuery: async (query) => {
                const result = await extractor([query], { pooling: 'mean', normalize: true });
                return result.tolist()[0];
            }
        };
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
        if (!this.vectorStore) {
            throw new Error('Vector store not initialized');
        }
        const k = options.k || 3;
        const results = await this.vectorStore.similaritySearchWithScore(query, k);
        return results;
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
        console.log('Processing query:', question);
        try {
            // 确保workflow已经初始化
            if (!this.workflow) {
                throw new Error('Workflow not initialized');
            }
            try {
                const app = this.supervisorApp ||
                    this.workflow.compile({ checkpointer: this.cp });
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
                const result = await app.invoke({
                    messages: messages,
                }, threadId
                    ? { configurable: { thread_id: String(threadId) } }
                    : undefined);
                console.log('Query processing completed successfully');
                try {
                    const structured = result === null || result === void 0 ? void 0 : result.structuredResponse;
                    let finalReply = structured &&
                        typeof structured === 'object' &&
                        typeof structured.finalReply === 'string'
                        ? structured.finalReply
                        : '';
                    if (!finalReply) {
                        const msgs = (result === null || result === void 0 ? void 0 : result.messages) || [];
                        // 从后往前查找，但优先避开 supervisor 产生的总结性消息
                        for (let i = msgs.length - 1; i >= 0; i--) {
                            const m = msgs[i];
                            const role = (m && (m.role || ((_a = m === null || m === void 0 ? void 0 : m.kwargs) === null || _a === void 0 ? void 0 : _a.role))) || '';
                            const name = (m && (m.name || ((_b = m === null || m === void 0 ? void 0 : m.kwargs) === null || _b === void 0 ? void 0 : _b.name))) || '';
                            const text = (m && typeof m.content === 'string' && m.content) ||
                                ((m === null || m === void 0 ? void 0 : m.kwargs) &&
                                    typeof m.kwargs.content === 'string' &&
                                    m.kwargs.content) ||
                                '';
                            // 如果消息来自子智能体且有内容，则采纳
                            if (text &&
                                name !== 'supervisor' &&
                                (role === 'assistant' ||
                                    role === 'ai' ||
                                    role === 'assistant:final')) {
                                finalReply = text;
                                break;
                            }
                        }
                        // 如果还是没找到（说明全是 supervisor 的消息），才勉强使用最后一个消息
                        if (!finalReply && msgs.length > 0) {
                            const lastMsg = msgs[msgs.length - 1];
                            finalReply =
                                (lastMsg === null || lastMsg === void 0 ? void 0 : lastMsg.content) || ((_c = lastMsg === null || lastMsg === void 0 ? void 0 : lastMsg.kwargs) === null || _c === void 0 ? void 0 : _c.content) || finalReply;
                        }
                    }
                    return { ...result, structuredResponse: { finalReply } };
                }
                catch (_h) {
                    return result;
                }
            }
            catch (workflowError) {
                // 工作流执行失败时的回退处理
                console.warn('Workflow execution failed, using fallback response:', workflowError);
                // 根据错误类型提供不同的回退响应
                if (((_d = workflowError.message) === null || _d === void 0 ? void 0 : _d.includes('timeout')) ||
                    ((_e = workflowError.message) === null || _e === void 0 ? void 0 : _e.includes('timed out'))) {
                    return this.getDirectLLMResponse(question, '工具执行超时，以下是基于已有知识的回答：');
                }
                else if (((_f = workflowError.message) === null || _f === void 0 ? void 0 : _f.includes('connect')) ||
                    ((_g = workflowError.message) === null || _g === void 0 ? void 0 : _g.includes('network'))) {
                    return this.getDirectLLMResponse(question, '网络连接问题，以下是基于已有知识的回答：');
                }
                else {
                    return this.getDirectLLMResponse(question, '工具执行出错，以下是基于已有知识的回答：');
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
        var _a;
        try {
            // 使用LLM直接回答，不经过工具调用链
            const app = this.supervisorApp || this.workflow.compile({ checkpointer: this.cp });
            const response = await app.invoke(`
        请直接回答用户问题，不需要调用任何工具。
        用户问题: ${question}
        请提供简洁、友好的回答。
      `);
            const content = (response === null || response === void 0 ? void 0 : response.content) ||
                ((_a = ((response === null || response === void 0 ? void 0 : response.messages) || [])[0]) === null || _a === void 0 ? void 0 : _a.content) ||
                '';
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
            ];
            const existRes = await client.query("select table_name from information_schema.tables where table_schema='public'");
            const allNames = existRes.rows.map(r => r.table_name);
            const targets = Array.from(new Set([
                ...known.filter(n => allNames.includes(n)),
                ...allNames.filter(n => /^checkpoint/i.test(n) ||
                    /_(writes|blobs|state|parents|threads)$/i.test(n)),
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
        const app = this.supervisorApp || this.workflow.compile({ checkpointer: this.cp });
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
        }, threadId
            ? {
                streamMode: ['messages'],
                configurable: { thread_id: String(threadId) },
            }
            : { streamMode: ['messages'] });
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
            const app = this.supervisorApp || this.workflow.compile({ checkpointer: this.cp });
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZGVlcFNlZWtBZ2VudC5zZXJ2aWNlLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL3NlcnZpY2UvZGVlcFNlZWtBZ2VudC5zZXJ2aWNlLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBQUEsa0RBQW1EO0FBQ25ELHlCQUF1QjtBQUN2Qiw0RUFBNEU7QUFDNUUseUNBQTREO0FBQzVELHVDQUFrRDtBQUNsRCxxQ0FBcUM7QUFDckMsaURBQWdFO0FBQ2hFLGdEQUFnRDtBQUNoRCw0REFBaUU7QUFDakUsMEVBQW1FO0FBQ25FLG9EQUFtRDtBQUNuRCwyQkFBNEI7QUFDNUIsb0RBQWdFO0FBQ2hFLHVDQUF5QjtBQUN6Qiw0RUFBNEU7QUFDNUUsNkVBQTZFO0FBQzdFLG1FQUEyRTtBQUMzRSxpREFBNkM7QUFDN0MsZ0hBQWdIO0FBQ2hILDREQUE0RDtBQUM1RCxJQUFJLG9CQUFvQixHQUFRLElBQUksQ0FBQztBQUNyQyxJQUFJO0lBQ0YsTUFBTSxHQUFHLEdBQUcsT0FBTyxDQUFDLFdBQVcsQ0FBQyxDQUFDO0lBQ2pDLElBQUksR0FBRyxJQUFJLE9BQU8sR0FBRyxDQUFDLGdCQUFnQixLQUFLLFVBQVUsRUFBRTtRQUNyRCxvQkFBb0IsR0FBRyxHQUFHLENBQUMsZ0JBQWdCLENBQUM7S0FDN0M7Q0FDRjtBQUFDLFdBQU0sR0FBRTtBQUNWLE1BQU0sa0JBQWtCLEdBQUcsQ0FBQyxNQUFXLEVBQUUsRUFBRSxDQUN6QyxvQkFBb0IsQ0FBQyxDQUFDLENBQUMsb0JBQW9CLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQztBQUUvRCxTQUFTLHVCQUF1QjtJQUM5QixNQUFNLEdBQUcsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLHFCQUFxQixJQUFJLEVBQUUsQ0FBQztJQUNwRCxNQUFNLENBQUMsR0FBRyxHQUFHLENBQUM7SUFDZCxJQUFJLENBQUMsQ0FBQztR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