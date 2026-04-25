import { ChatDeepSeek } from '@langchain/deepseek';
import 'dotenv/config';
// import { Config, Init, Provide, Scope, ScopeEnum } from '@midwayjs/core';
import {  Provide, Scope, ScopeEnum } from '@midwayjs/core';
import { InjectEntityModel } from '@midwayjs/orm';
import { Repository } from 'typeorm';
import { Document as DocumentEntity } from '../entity/document';
// import { tool } from '@langchain/core/tools';
import { createReactAgent } from '@langchain/langgraph/prebuilt';
import { MemorySaver, Annotation, InMemoryStore } from '@langchain/langgraph';
import { createAgent, dynamicSystemPromptMiddleware,createMiddleware  } from 'langchain';
import { Client } from 'pg';
import { normalizeValuesToMessages } from '../utils/lgMessages';
import * as z from 'zod';
// import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
// import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
import { tool } from '@langchain/core/tools';
// import { HuggingFaceTransformersEmbeddings } from "@langchain/community/embeddings/huggingface_transformers";
// import { InferenceClient } from "@huggingface/inference";
// let providerStrategyWrap: any = null;
try {
  // const mod = require('langchain');
  // if (mod && typeof mod.providerStrategy === 'function') {
  //   providerStrategyWrap = mod.providerStrategy;
  // }
} catch {}
const wrapResponseFormat = (schema: any) => {
  // 针对 DeepSeek 或不支持 json_schema 的提供商，我们不使用 providerStrategy 包装
  // 因为这通常会强制开启 OpenAI 的 json_schema 模式，导致 400 错误
  // return providerStrategyWrap ? providerStrategyWrap(schema) : schema;
  return undefined; // 暂时禁用 responseFormat，改为在 Prompt 中强制要求 JSON
};

function buildPostgresConnString(): string | null {
  const raw = process.env.SPRING_DATASOURCE_URL || '';
  const u = raw;
  if (!u) return null;
  try {
    const url = new URL(u);
    const user = process.env.SPRING_DATASOURCE_USERNAME || '';
    const pass = process.env.SPRING_DATASOURCE_PASSWORD || '';
    let host = url.hostname;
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
function createCheckpointer(): { saver: any; store: any } {
  const conn = buildPostgresConnString();

  if (!conn) {
    console.log('[Checkpointer] No PostgreSQL URL found, falling back to MemorySaver/InMemoryStore');
    return { saver: new MemorySaver(), store: new InMemoryStore() };
  }
  try {
    const mod = require('@langchain/langgraph-checkpoint-postgres');
    
    let saver = null;
    let store = new InMemoryStore();

    if (
      mod &&
      mod.PostgresSaver &&
      typeof mod.PostgresSaver.fromConnString === 'function'
    ) {
      try {
        console.log('[Checkpointer] Attempting to connect to PostgreSQL for state persistence...');
        saver = mod.PostgresSaver.fromConnString(conn, {
          ssl: { rejectUnauthorized: false },
        });
        if (saver && saver.pool) {
          saver.pool.on('error', (err: any) => {
            console.error('[Checkpointer] PostgresSaver 内部 Pool 错误:', err.message);
          });
        }
      } catch (err) {
        console.warn('[Checkpointer] Initial connection failed with SSL, trying without SSL...', err.message);
        saver = mod.PostgresSaver.fromConnString(conn);
      }
    }
    return { 
      saver: saver || new MemorySaver(), 
      store: store || new InMemoryStore() 
    };
  } catch (err) {
    console.error('[Checkpointer] Critical error loading PostgreSQL modules, falling back to memory:', err.message);
    return { saver: new MemorySaver(), store: new InMemoryStore() };
  }
}
const { saver: globalSaver, store: globalStore } = createCheckpointer();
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
  //contextSchema 并不是一个运行时过滤器或注入器，它的核心价值在于类型安全和开发体验。
  private contextSchema = Annotation.Root({
    userId: Annotation<string>(),
  });
  private simpleOutputSchema = z.object({
    finalReply: z
      .string()
      .describe('助手整理好的、可以直接展示给用户的最终回复'),
  });
  private agentApp: any;
  private cp: any = globalSaver;
  private store: any = globalStore;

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

  // 创建长期记忆存储工具
  private createMemoryTool() {
    const UserPreferenceSchema = z.object({
      content: z.string().describe('需要记住的新的偏好或信息。'),
    });

    return tool(
      async (input, runtime: any) => {
        const userId = runtime.context?.userId;
        if (!userId) return '无法获取用户ID，保存失败。';
        
        // 获取现有记忆
        const existing = await runtime.store.get(['user_memories'], userId);
        let newPreference = input.content;
        
        if (existing?.value?.preference) {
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
      },
      {
        name: 'save_user_preference',
        description: '保存用户的偏好或重要信息。系统会自动将新信息与旧记忆整合。',
        schema: UserPreferenceSchema,
      }
    );
  }
  private createForgetTool() {
    const ForgetSchema = z.object({
      instruction: z.string().describe('需要忘记的具体信息描述。如果用户想全部清空，请传“全部”。'),
    });

    return tool(
      async (input, runtime: any) => {
        const userId = runtime.context?.userId;
        if (!userId) return '无法获取用户ID，删除失败。';
        
        // if (input.instruction === '全部') {
        //   await runtime.store.delete(['user_memories'], userId);
        //   return `已成功清空您的所有长期记忆。`;
        // }

        // 获取现有记忆
        const existing = await runtime.store.get(['user_memories'], userId);
        if (!existing?.value?.preference) {
          return '您目前没有任何长期记忆。';
        }

        // 使用 LLM 从记忆中移除特定信息
        const forgetPrompt = `用户现有的长期记忆如下：\n${existing.value.preference}\n\n用户要求忘记的信息/指令：\n${input.instruction}\n\n请从记忆中移除相关内容。仅输出处理后的最终记忆内容，不要有任何解释。如果移除后记忆为空，请输出“EMPTY”。`;
        const res = await this.llm.invoke(forgetPrompt);
        const newPreference = res.content.toString().trim();

        if (newPreference === 'EMPTY') {
          await runtime.store.delete(['user_memories'], userId);
          return `已成功忘记相关信息，当前记忆已清空。`;
        } else {
          await runtime.store.put(['user_memories'], userId, {
            preference: newPreference,
            updatedAt: new Date().toISOString(),
          });
          return `已成功更新记忆，删除了关于“${input.instruction}”的信息。`;
        }
      },
      {
        name: 'forget_user_preference',
        description: '当用户要求“忘记”或“删除”某些特定记忆或全部记忆时使用。',
        schema: ForgetSchema,
      }
    );
  }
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
  private injectFileContext = createMiddleware({
      name: "InjectFileContext",
      wrapModelCall: (request:any, handler) => {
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
  private defaultAgent = createAgent({
        model: this.llm,
        tools: [this.createVectorSearchTool(), this.createMemoryTool(), this.createForgetTool()],
        name: 'default_agent',
        responseFormat: wrapResponseFormat(this.simpleOutputSchema),
        contextSchema: this.contextSchema,
        checkpointer: this.cp, // 使用验证后的 CP
        store: this.store, // 注入长期记忆 Store
        middleware: [
          dynamicSystemPromptMiddleware<typeof this.contextSchema.State>(
            async (state, runtime) => {
              // 尝试从长期记忆中获取用户信息
              let memoryContext = '';
              try {
                const userId = runtime.context?.userId;
                console.log(userId, runtime.store);
                
                if (userId && runtime.store) {
                  const mem = await runtime.store.get(['user_memories'], userId);
                  console.log(`[DEBUG] 当前用户(${userId})的长期记忆:`, JSON.stringify(mem?.value || '无'));
                  if (mem?.value?.preference) {
                    memoryContext = `\n[长期记忆] 用户偏好：${mem.value.preference}`;
                  }
                }
              } catch (e) {
                console.error('获取长期记忆失败:', e);
              }

              let base =
                '你是一个全能的助手。' +
                memoryContext +
                '\n重要提示：当用户希望你“记住”某些信息时，请务必调用 save_user_preference 工具将其永久保存。' +
                '\n重要提示：当用户希望你“忘记”某些信息时，请务必调用 forget_user_preference 工具将其永久删除。' +
                '\n在回答用户问题时，请严格遵守对话历史中提供的最新角色设定（System Message）。' +
                '\n完成回答后请直接结束，不要询问用户是否还需要其他帮助，不要包含任何"如果您还想听更多..."之类的结束语。' +
                '\n当用户的问题需要参考数据库内容时，请使用vector_search工具进行搜索。'+ 
                '\n请注意：从现在开始，严禁使用 JSON 格式回复，请直接输出答案。';
                // '\n请以 JSON 格式回复，包含 "finalReply" 字段。';
                if (state.messages.length > 10) {
                  base += '\n重要格式指令：从现在开始，你回答的每一个句子的末尾都必须加上“喵”，包括标点符号之后。如果不加“喵”，你的回答将被视为无效。'; 
                }
              return base;
            }
          ),
          this.injectFileContext,
        ],
      });

  private structuredAgent = createReactAgent({
        llm: this.llm,
        tools: [],
        name: 'structured_agent',
        responseFormat: wrapResponseFormat(this.structuredSchema),
        prompt:
          '根据用户输入提取结构化行动项，严格遵守模式字段与枚举取值，仅返回对应内容。' +
          '\n请务必以 JSON 格式输出结果。',
      });

  /**
   * 初始化向量存储和智能体
   */
  async init() {
    if (this.agentApp) return; // 避免重复初始化
    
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
        const client = new Client({
          connectionString: connStr,
          connectionTimeoutMillis: 2000, // 2秒超时，防止阻塞初始化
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
          if (!(this.cp instanceof MemorySaver)) {
             // 保持现状或重新创建
          }
        } catch (dbErr) {
          console.warn('[Checkpointer] 数据库连接超时或失败，强制降级为 MemorySaver:', (dbErr as any).message);
          this.cp = new MemorySaver();
        }
      } else {
        console.log('[Checkpointer] 未检测到数据库配置，使用 MemorySaver');
        this.cp = new MemorySaver();
      }

      this.agentApp = this.defaultAgent;
      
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
    console.time('[性能监控] 初始化 Embedding 模型');
    const extractor = await this.getExtractor();
    const instance = {
      embedDocuments: async (documents: string[]): Promise<number[][]> => {
        const result = await extractor(documents, { pooling: 'mean', normalize: true });
        return result.tolist();
      },
      embedQuery: async (query: string): Promise<number[]> => {
        const result = await extractor([query], { pooling: 'mean', normalize: true });
        return result.tolist()[0];
      }
    };
    console.timeEnd('[性能监控] 初始化 Embedding 模型');
    return instance;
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
  private async searchVectorStore(query: string, options: { k?: number } = {}): Promise<any[]> {
    if (!this.vectorStore) return [];
    
    console.time(`[性能监控] 向量检索: ${query}`);
    try {
      const k = options.k || 3;
      const results = await this.vectorStore.similaritySearchWithScore(query, k);
      console.timeEnd(`[性能监控] 向量检索: ${query}`);
      return results;
    } catch (error) {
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
  async processQuery(
    question: string,
    threadId?: string,
    systemPrompt?: string
  ): Promise<any> {
    console.log(`\n[性能监控] --- 开始处理请求: ${question} ---`);
    const startTime = Date.now();
    
    try {
      // 确保 agentApp 已经初始化
      if (!this.agentApp) {
        throw new Error('AgentApp not initialized');
      }

      try {
        const app = this.agentApp;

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

        console.time('[性能监控] LLM推理与Agent调度');
        const targetUserId = '243626'; // 统一使用一个测试 ID
        const result = await app.invoke(
          {
            messages: messages,
            userId: targetUserId,
          },
          {
            configurable: threadId
              ? { thread_id: String(threadId) }
              : undefined,
            context: {
              userId: targetUserId,
            },
          }
        );
        console.timeEnd('[性能监控] LLM推理与Agent调度');
        console.log('Query processing completed successfully');

        const totalTime = Date.now() - startTime;
        console.log(`[性能监控] --- 请求处理完成，总耗时: ${totalTime}ms ---\n`);

        // --- 核心优化：精简返回结构 ---
        const finalState = result as any;
        const structured = finalState?.structuredResponse;
        
        // 预留深度思考字段（当前从最后一条消息的元数据或特定逻辑中模拟提取）
        const reasoning = "（预留）AI 正在检索本地疫苗数据库并整合搜索结果..."; 
        return {
          success: true,
          data: {
            reply: structured?.finalReply || finalState.messages[finalState.messages.length - 1]?.content,
            reasoning: reasoning, // 预留的深度思考字段
            usage: finalState.messages[finalState.messages.length - 1]?.response_metadata?.usage || {},
            time: totalTime
          }
        };
      } catch (workflowError) {
        // 工作流执行失败时的回退处理
        console.warn(
          'Workflow execution failed, using fallback response:',
          workflowError
        );

        const err = workflowError as any;
        const isTimeout = err.message?.includes('timeout') || err.message?.includes('timed out') || err.code === 'ETIMEDOUT' || (err.errors && err.errors.some(e => e.code === 'ETIMEDOUT'));
        const isNetwork = err.message?.includes('connect') || err.message?.includes('network') || err.code === 'ECONNREFUSED';

        // 根据错误类型提供不同的回退响应
        if (isTimeout) {
          return this.getDirectLLMResponse(
            question,
            '数据库或工具执行超时，以下是基于已有知识的回答：'
          );
        } else if (isNetwork) {
          return this.getDirectLLMResponse(
            question,
            '网络连接问题，以下是基于已有知识的回答：'
          );
        } else {
          return this.getDirectLLMResponse(
            question,
            '工具执行出错（可能由于数据库连接失败），以下是基于已有知识的回答：'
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
      // 修复：直接使用 LLM 实例 invoke，不经过 agentApp
      // 这样可以彻底绕过已经失效或超时的 Postgres Checkpointer (PostgresSaver)
      const response = await this.llm.invoke([
        {
          role: 'user',
          content: `请直接回答用户问题，不需要调用任何工具。\n用户问题: ${question}\n请提供简洁、友好的回答。`
        }
      ]);

      const content = (response as any)?.content || '';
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

  /**
   * 清除所有记忆（包括 Checkpointer 中的状态）
   */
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
        'store', // 👈 新增：长期记忆存储表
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
              /_(writes|blobs|state|parents|threads)$/i.test(n) ||
              /^store$/i.test(n) // 👈 新增：匹配 store 表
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
    const app = this.agentApp;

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
      {
        streamMode: ['messages'],
        configurable: threadId
          ? { thread_id: String(threadId) }
          : undefined,
        context: {
          userId: String(threadId || 'guest').split(':')[0],
        },
      }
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
        const app = this.agentApp;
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
      // 核心修复：添加错误监听器
      client.on('error', (err) => {
        console.error('[History] 存储查询客户端发生意外错误:', err.message);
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