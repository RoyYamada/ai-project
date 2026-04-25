import 'dotenv/config';
export declare class DeepSeekAgentService {
    private llm;
    private documentRepository;
    private extractor;
    private vectorStore;
    private contextSchema;
    private simpleOutputSchema;
    private agentApp;
    private cp;
    private store;
    private structuredSchema;
    private createMemoryTool;
    private createForgetTool;
    private createVectorSearchTool;
    /**
     * 向向量存储添加单个文档
     */
    addDocumentToVectorStore(content: string, metadata: any): Promise<void>;
    private injectFileContext;
    private defaultAgent;
    private structuredAgent;
    /**
     * 初始化向量存储和智能体
     */
    init(): Promise<void>;
    private getExtractor;
    private createEmbeddingsInstance;
    getEmbeddings(texts: string[]): Promise<any>;
    /**
     * 封装向量搜索功能
     * @param query 查询字符串
     * @param options 搜索选项
     * @returns 搜索结果
     */
    private searchVectorStore;
    /**
     * 处理用户查询的公共方法
     * @param question 用户的查询问题
     * @param threadId 会话ID
     * @param systemPrompt 可选的动态人设指令
     * @returns 查询结果
     */
    processQuery(question: string, threadId?: string, systemPrompt?: string): Promise<any>;
    processStructured(question: string, threadId?: string): Promise<any>;
    /**
     * 直接使用LLM生成回退响应，不经过工具调用
     */
    private getDirectLLMResponse;
    purgeThreadMemory(threadId: string): Promise<{
        success: boolean;
        affected: Record<string, number>;
    }>;
    /**
     * 清除所有记忆（包括 Checkpointer 中的状态）
     */
    purgeAllMemory(): Promise<{
        success: boolean;
        truncated: string[];
    }>;
    /**
     * 使用流式方式处理查询，逐步返回模型生成的内容
     */
    streamQuery(question: string, threadId?: string, systemPrompt?: string): Promise<any>;
    getThreadHistory(threadId: string): Promise<any>;
}
