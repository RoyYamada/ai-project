import { ChatDeepSeek } from '@langchain/deepseek';
import 'dotenv/config';
// import { Config, Init, Provide, Scope, ScopeEnum } from '@midwayjs/core';
import {  Provide, Scope, ScopeEnum } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/orm';
import { Repository } from 'typeorm';
import { Document as DocumentEntity } from '../entity/document';
// import { tool } from '@langchain/core/tools';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { createSupervisor } from '@langchain/langgraph-supervisor';
import { MemorySaver } from '@langchain/langgraph';
import { Client } from 'pg';
import { normalizeValuesToMessages } from '../utils/lgMessages';
import * as z from 'zod';
// import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
// import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
import { tool } from '@langchain/core/tools';
// import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/huggingface_transformers";
// import { InferenceClient } from "@huggingface/inference";
let providerStrategyWrap: any = null;
try {
  const mod = require('langchain');
  if (mod && typeof mod.providerStrategy === 'function') {
    providerStrategyWrap = mod.providerStrategy;
  }
} catch {}
const wrapResponseFormat = (schema: any) =>
  providerStrategyWrap ? providerStrategyWrap(schema) : schema;

function buildPostgresConnString(): string | null {
  const raw = process.env.SPRING_DATASOURCE_URL || '';
  const u = raw;
  if (!u) return null;
  try {
    const url = new URL(u);
    const user = process.env.SPRING_DATASOURCE_USERNAME || '';
    const pass = process.env.SPRING_DATASOURCE_PASSWORD || '';
    const host = url.hostname;
    const port = url.port || '5432';
    const db = url.pathname.replace(/^\//, '') || 'postgres';

    const qs = url.search ? url.search : '';
    if (!user || !pass) return null;
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(
      pass
    )}@${host}:${port}/${db}${qs}`;
  } catch (err) {
    return null;
  }
}
function createCheckpointer(): any {
  const conn = buildPostgresConnString();

  if (!conn) return new MemorySaver();
  try {
    const mod = require('@langchain/langgraph-checkpoint-postgres');
    let saver = null;
    if (
      mod &&
      mod.PostgresSaver &&
      typeof mod.PostgresSaver.fromConnString === 'function'
    ) {
      try {
        saver = mod.PostgresSaver.fromConnString(conn, {
          ssl: { rejectUnauthorized: false },
        });
      } catch (err) {
        saver = mod.PostgresSaver.fromConnString(conn);
      }
    }
    return saver || new MemorySaver();
  } catch (err) {
    console.log(1123414, err);
    return new MemorySaver();
  }
}
const checkpointer = createCheckpointer();
@Provide()
@Scope(ScopeEnum.Singleton)
export class DeepSeekAgentService {
  private llm = new ChatDeepSeek({
    model: 'deepseek-chat',
    temperature: 0,
    // other params...
  });

  @InjectEntityModel(DocumentEntity)
  private documentRepository: Repository<DocumentEntity>;

  // @Config('search')
  // private searchConfig: any;

  private extractor: any = null;  // 缓存 pipeline 实例
  private vectorStore: MemoryVectorStore | null = null;  // 缓存向量存储实例
  private simpleOutputSchema = z.object({
    finalReply: z
      .string()
      .describe('助手整理好的、可以直接展示给用户的最终回复'),
  });
  private supervisorApp: any;
  private cp: any = checkpointer;
  // 创建向量搜索工具
  private createVectorSearchTool() {
    return tool(
      async (input) => {
        try {
          const results = await this.searchVectorStore(input.query, { k: input.k });
          return JSON.stringify(results.map(([doc, score]) => ({
            content: doc.pageContent,
            score: score
          })));
        } catch (error) {
          return `搜索失败: ${error.message}`;
        }
      },
      {
        name: "vector_search",
        description: "用于搜索与查询相关的文档内容，返回最相似的结果",
        schema: z.object({
          query: z.string(),
          k: z.number().optional()
        })
      }
    );
  }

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

  private defaultAgent = createReactAgent({
    llm: this.llm,
    tools: [this.createVectorSearchTool()],
    name: 'default_agent',
    responseFormat: wrapResponseFormat(this.simpleOutputSchema),
    prompt:
      '你是一个全能的助手。' +
      '\n重要提示：在回答用户问题时，请严格遵守对话历史中提供的最新角色设定（System Message）。' +
      '\n完成回答后请直接结束，不要询问用户是否还需要其他帮助，不要包含任何"如果您还想听更多..."之类的结束语。' +
      '\n当用户的问题需要参考文档内容时，请使用vector_search工具进行搜索。',
  });
  private structuredSchema: any = {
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
  private structuredAgent = createReactAgent({
    //结构化输出智能体
    llm: this.llm,
    tools: [],
    name: 'structured_agent',
    responseFormat: wrapResponseFormat(this.structuredSchema),
    prompt:
      '根据用户输入提取结构化行动项，严格遵守模式字段与枚举取值，仅返回对应内容。',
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
  private workflow = createSupervisor({ 
    agents: [this.defaultAgent as any], //, this.researchAgent as any
    llm: this.llm,
    prompt:
      '你是一个严格的代理调度器。你的职责仅限于管理子智能体。' +
      '\n1. 你严禁作为“助手”与用户直接对话。' +
      '\n2. 你不具备任何情感、问候语或总结能力。' +
      '\n3. 当子智能体（如 default_agent）返回结果后，你必须**直接结束对话**。' +
      '\n4. 如果你必须生成回复，你必须**逐字复制**子智能体的原始回答，严禁添加任何前缀、后缀、总结、评价或问候语（例如：绝对不能说“刚才为您讲了...”、“如果您还想...”）。' +
      '\n5. 你的角色是透明的，用户不应该感知到你的存在。',   
  });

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
  async addDocumentToVectorStore(content: string, metadata: any) {
    if (!this.vectorStore) return;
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
    if (this.supervisorApp) return; // 避免重复初始化
    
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
        this.vectorStore = new MemoryVectorStore(embeddingsInstance);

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
      } catch (error) {
        console.warn('向量存储初始化失败:', error.message);
      }
      
      console.log('Workflow compiled successfully');
      console.log('DeepSeekAgentService initialization completed successfully');
    } catch (error) {
      console.error('Error during DeepSeekAgentService initialization:', error);
    }
  }
  private async getExtractor() {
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
  private async createEmbeddingsInstance() {
    const extractor = await this.getExtractor();
    return {
      embedDocuments: async (documents: string[]): Promise<number[][]> => {
        const result = await extractor(documents, { pooling: 'mean', normalize: true });
        return result.tolist();
      },
      embedQuery: async (query: string): Promise<number[]> => {
        const result = await extractor([query], { pooling: 'mean', normalize: true });
        return result.tolist()[0];
      }
    };
  }
  
  async getEmbeddings(texts: string[]): Promise<any> {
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
  async searchVectorStore(query: string, options: { k?: number } = {}): Promise<any[]> {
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
  async processQuery(
    question: string,
    threadId?: string,
    systemPrompt?: string
  ): Promise<any> {
    console.log('Processing query:', question);
    try {
      // 确保workflow已经初始化
      if (!this.workflow) {
        throw new Error('Workflow not initialized');
      }

      try {
        const app =
          this.supervisorApp ||
          this.workflow.compile({ checkpointer: this.cp });

        const messages: any[] = [];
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

        const result = await app.invoke(
          {
            messages: messages,
          },
          threadId
            ? { configurable: { thread_id: String(threadId) } }
            : undefined
        );
        console.log('Query processing completed successfully');
        try {
          const structured = (result as any)?.structuredResponse;
          let finalReply =
            structured &&
            typeof structured === 'object' &&
            typeof (structured as any).finalReply === 'string'
              ? (structured as any).finalReply
              : '';
          if (!finalReply) {
            const msgs = (result as any)?.messages || [];
            // 从后往前查找，但优先避开 supervisor 产生的总结性消息
            for (let i = msgs.length - 1; i >= 0; i--) {
              const m = msgs[i];
              const role = (m && (m.role || m?.kwargs?.role)) || '';
              const name = (m && (m.name || m?.kwargs?.name)) || '';
              const text =
                (m && typeof m.content === 'string' && m.content) ||
                (m?.kwargs &&
                  typeof m.kwargs.content === 'string' &&
                  m.kwargs.content) ||
                '';

              // 如果消息来自子智能体且有内容，则采纳
              if (
                text &&
                name !== 'supervisor' &&
                (role === 'assistant' ||
                  role === 'ai' ||
                  role === 'assistant:final')
              ) {
                finalReply = text;
                break;
              }
            }

            // 如果还是没找到（说明全是 supervisor 的消息），才勉强使用最后一个消息
            if (!finalReply && msgs.length > 0) {
              const lastMsg = msgs[msgs.length - 1];
              finalReply =
                lastMsg?.content || lastMsg?.kwargs?.content || finalReply;
            }
          }
          return { ...(result as any), structuredResponse: { finalReply } };
        } catch {
          return result;
        }
      } catch (workflowError) {
        // 工作流执行失败时的回退处理
        console.warn(
          'Workflow execution failed, using fallback response:',
          workflowError
        );
        // 根据错误类型提供不同的回退响应
        if (
          workflowError.message?.includes('timeout') ||
          workflowError.message?.includes('timed out')
        ) {
          return this.getDirectLLMResponse(
            question,
            '工具执行超时，以下是基于已有知识的回答：'
          );
        } else if (
          workflowError.message?.includes('connect') ||
          workflowError.message?.includes('network')
        ) {
          return this.getDirectLLMResponse(
            question,
            '网络连接问题，以下是基于已有知识的回答：'
          );
        } else {
          return this.getDirectLLMResponse(
            question,
            '工具执行出错，以下是基于已有知识的回答：'
          );
        }
      }
    } catch (error) {
      console.error('Critical error processing query:', error);
      // 最终的安全网
      return {
        messages: [
          {
            role: 'assistant',
            content:
              '很抱歉，处理您的请求时发生错误。请尝试以下操作：\n1. 重新表述您的问题\n2. 稍后再试\n3. 如果问题持续存在，请联系系统管理员',
          },
        ],
      };
    }
  }

  async processStructured(question: string, threadId?: string): Promise<any> {
    const result = await this.structuredAgent.invoke(
      {
        messages: [
          {
            role: 'user',
            content: question,
          },
        ],
      },
      threadId ? { configurable: { thread_id: String(threadId) } } : undefined
    );
    const structured = (result as any)?.structuredResponse;
    if (structured && typeof structured === 'object') {
      return { success: true, structuredResponse: structured };
    }
    try {
      const msgs = (result as any)?.messages || [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i];
        const text =
          (m && typeof m.content === 'string' && m.content) ||
          (m?.kwargs &&
            typeof m.kwargs.content === 'string' &&
            m.kwargs.content) ||
          '';
        const jsonMatch =
          text && text.match(/\{[\s\S]*\}/) ? text.match(/\{[\s\S]*\}/)[0] : '';
        if (jsonMatch) {
          const obj = JSON.parse(jsonMatch);
          return { success: true, structuredResponse: obj };
        }
      }
    } catch (error) {
      console.log(error);
    }
    return { success: false, message: '未获取到结构化输出' };
  }

  /**
   * 直接使用LLM生成回退响应，不经过工具调用
   */
  private async getDirectLLMResponse(
    question: string,
    prefix: string
  ): Promise<any> {
    try {
      // 使用LLM直接回答，不经过工具调用链
      const app =
        this.supervisorApp || this.workflow.compile({ checkpointer: this.cp });
      const response = await app.invoke(`
        请直接回答用户问题，不需要调用任何工具。
        用户问题: ${question}
        请提供简洁、友好的回答。
      `);

      const content =
        (response as any)?.content ||
        ((response as any)?.messages || [])[0]?.content ||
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
    } catch (llmError) {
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

  async purgeThreadMemory(
    threadId: string
  ): Promise<{ success: boolean; affected: Record<string, number> }> {
    const connStr = buildPostgresConnString();
    if (!connStr) return { success: false, affected: {} };
    const client = new Client({
      connectionString: connStr,
      ssl: { rejectUnauthorized: false },
    });
    const affected: Record<string, number> = {};
    try {
      await client.connect();
      const tablesRes = await client.query(
        "select table_name from information_schema.columns where table_schema='public' and column_name='thread_id'"
      );
      for (const row of tablesRes.rows) {
        const t = row.table_name;
        const res = await client.query(
          `delete from "${t}" where thread_id=$1`,
          [String(threadId)]
        );
        affected[t] = res.rowCount || 0;
      }
      const candidatesRes = await client.query(
        "select table_name from information_schema.tables where table_schema='public' and (table_name ilike 'checkpoint%' or table_name ilike '%write%' or table_name ilike '%blob%' or table_name ilike '%state%')"
      );
      for (const row of candidatesRes.rows) {
        const t = row.table_name;
        if (affected[t]) continue;
        try {
          const res = await client.query(
            `delete from "${t}" where thread_id=$1`,
            [String(threadId)]
          );
          affected[t] = res.rowCount || 0;
        } catch {}
      }
      try {
        const mod = require('@langchain/langgraph-checkpoint-postgres');
        if (mod?.PostgresSaver?.fromConnString) {
          const saver = mod.PostgresSaver.fromConnString(connStr, {
            ssl: { rejectUnauthorized: false },
          });
          if (saver && typeof saver.setup === 'function') {
            await saver.setup();
          }
        }
      } catch {}
      return { success: true, affected };
    } catch {
      return { success: false, affected };
    } finally {
      try {
        await client.end();
      } catch {}
    }
  }

  async purgeAllMemory(): Promise<{ success: boolean; truncated: string[] }> {
    const connStr = buildPostgresConnString();
    if (!connStr) return { success: false, truncated: [] };
    const client = new Client({
      connectionString: connStr,
      ssl: { rejectUnauthorized: false },
    });
    const truncated: string[] = [];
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
      const existRes = await client.query(
        "select table_name from information_schema.tables where table_schema='public'"
      );
      const allNames: string[] = existRes.rows.map(r => r.table_name);
      const targets = Array.from(
        new Set<string>([
          ...known.filter(n => allNames.includes(n)),
          ...allNames.filter(
            n =>
              /^checkpoint/i.test(n) ||
              /_(writes|blobs|state|parents|threads)$/i.test(n)
          ),
        ])
      );
      await client.query('begin');
      for (const t of targets) {
        try {
          await client.query(`delete from "${t}" where 1=1`);
          truncated.push(t);
        } catch {}
      }
      await client.query('commit');
      try {
        const mod = require('@langchain/langgraph-checkpoint-postgres');
        if (mod?.PostgresSaver?.fromConnString) {
          const saver = mod.PostgresSaver.fromConnString(connStr, {
            ssl: { rejectUnauthorized: false },
          });
          if (saver && typeof saver.setup === 'function') {
            await saver.setup();
          }
        }
      } catch {}
      return { success: true, truncated };
    } catch {
      return { success: false, truncated };
    } finally {
      try {
        await client.end();
      } catch {}
    }
  }

  /**
   * 使用流式方式处理查询，逐步返回模型生成的内容
   */
  async streamQuery(
    question: string,
    threadId?: string,
    systemPrompt?: string
  ): Promise<any> {
    const safeQuestion = String(question || '');
    if (!safeQuestion.trim()) {
      return (async function* () {
        yield JSON.stringify({ type: 'error', content: '问题参数不能为空' });
      })();
    }
    const app =
      this.supervisorApp || this.workflow.compile({ checkpointer: this.cp });

    const messages: any[] = [];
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

    const stream = await app.stream(
      {
        messages: messages,
      },
      threadId
        ? {
            streamMode: ['messages'],
            configurable: { thread_id: String(threadId) },
          }
        : { streamMode: ['messages'] }
    );

    // const stream = await this.llm.stream([
    //   {
    //     role: 'user',
    //     content: safeQuestion,
    //   },
    // ]);
    return stream;
  }

  async getThreadHistory(threadId: string): Promise<any> {
    const id = String(threadId || '').trim();
    if (!id) return { success: false, message: 'threadId 必须提供' };
    try {
      const app =
        this.supervisorApp || this.workflow.compile({ checkpointer: this.cp });
      const state = await (app as any).getState({
        configurable: { thread_id: id },
      });
      const rawMsgs: any[] =
        (state && state.values && (state.values as any).messages) || [];
      const toRole = (m: any): string => {
        if (m && typeof m.getType === 'function') return m.getType();
        if (m && typeof m._getType === 'function') return m._getType();
        if (typeof m?.role === 'string') return m.role;
        if (typeof m?.kwargs?.role === 'string') return m.kwargs.role;
        return '';
      };
      const toContent = (m: any): string => {
        if (typeof m?.content === 'string') return m.content;
        if (typeof m?.kwargs?.content === 'string') return m.kwargs.content;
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
        if (
          m &&
          typeof m.content === 'string' &&
          m.content &&
          (m.role === 'assistant' ||
            m.role === 'ai' ||
            m.role === 'assistant:final')
        ) {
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
    } catch (e1) {
      const connStr = buildPostgresConnString();
      if (!connStr)
        return { success: false, message: '无持久化存储，无法获取历史' };
      const client = new Client({
        connectionString: connStr,
        ssl: { rejectUnauthorized: false },
      });
      try {
        await client.connect();
        const fetchWrites = async (tid: string) => {
          const r = await client.query(
            'select * from checkpoint_writes where thread_id=$1 order by checkpoint_id asc',
            [tid]
          );
          return r.rows || [];
        };
        let rows = await fetchWrites(id);
        if ((!rows || rows.length === 0) && id.includes(':')) {
          const legacyId = id.split(':').pop() as string;
          if (legacyId) rows = await fetchWrites(legacyId);
        }
        const vals: any[] = [];
        for (const row of rows || []) {
          const b: any = (row as any)?.blob;
          null;
          if (!b) continue;
          if (Buffer.isBuffer(b)) {
            const s = b.toString('utf8');
            if (!s) continue;
            try {
              vals.push(JSON.parse(s));
            } catch {
              vals.push({ content: s });
            }
          } else if (typeof b === 'string') {
            try {
              vals.push(JSON.parse(b));
            } catch {
              vals.push({ content: b });
            }
          } else {
            vals.push(b);
          }
        }
        const msgs = normalizeValuesToMessages(vals);
        let finalReply = '';
        for (let i = msgs.length - 1; i >= 0; i--) {
          const m = msgs[i];
          if (
            m &&
            typeof m.content === 'string' &&
            m.content &&
            (m.role === 'assistant' ||
              m.role === 'ai' ||
              m.role === 'assistant:final')
          ) {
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
      } catch {
        return { success: false, message: '查询持久化存储失败' };
      } finally {
        try {
          await client.end();
        } catch {}
      }
    }
  }
}