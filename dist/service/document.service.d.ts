import { Document } from '../entity/document';
export declare class DocumentService {
    private documentRepository;
    private reminderRepository;
    private deepSeekAgentService;
    private extractor;
    private syncInterval;
    /**
     * 获取特征提取器
     * @returns 特征提取器实例
     */
    private getExtractor;
    /**
     * 生成文档的向量表示
     * @param content 文档内容
     * @returns 向量表示
     */
    generateVector(content: string): Promise<number[]>;
    /**
     * 存储文档到数据库
     * @param content 文档内容
     * @param type 文档类型
     * @param metadata 元数据
     * @returns 存储的文档
     */
    storeDocument(content: string, type: string, metadata?: any): Promise<Document>;
    /**
     * 搜索相关文档
     * @param query 查询字符串
     * @param type 文档类型（可选）
     * @param limit 返回数量限制
     * @returns 搜索结果
     */
    searchDocuments(query: string, type?: string, limit?: number): Promise<Document[]>;
    /**
     * 根据ID获取文档
     * @param id 文档ID
     * @returns 文档
     */
    getDocumentById(id: string): Promise<Document | null>;
    /**
     * 更新文档
     * @param id 文档ID
     * @param updates 更新内容
     * @returns 更新后的文档
     */
    updateDocument(id: string, updates: Partial<Document>): Promise<Document | null>;
    /**
     * 删除文档
     * @param id 文档ID
     * @returns 是否删除成功
     */
    deleteDocument(id: string): Promise<boolean>;
    /**
     * 同步reminder表数据到documents表
     * @returns 同步的记录数
     */
    syncRemindersToDocuments(): Promise<number>;
    init(): Promise<void>;
    destroy(): Promise<void>;
}
