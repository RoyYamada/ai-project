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
                console.time('[性能监控] LLM推理与Agent调度');
                const result = await app.invoke({
                    messages: messages,
                }, threadId
                    ? { configurable: { thread_id: String(threadId) } }
                    : undefined);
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