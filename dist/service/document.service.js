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
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocumentService = void 0;
const core_1 = require("@midwayjs/core");
const orm_1 = require("@midwayjs/orm");
const typeorm_1 = require("typeorm");
const document_1 = require("../entity/document");
const reminder_1 = require("../entity/reminder");
const uuid_1 = require("uuid");
const deepSeekAgent_service_1 = require("./deepSeekAgent.service");
let DocumentService = class DocumentService {
    constructor() {
        this.extractor = null; // 缓存 pipeline 实例
        this.syncInterval = null;
    }
    /**
     * 获取特征提取器
     * @returns 特征提取器实例
     */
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
    /**
     * 生成文档的向量表示
     * @param content 文档内容
     * @returns 向量表示
     */
    async generateVector(content) {
        const extractor = await this.getExtractor();
        // 生成向量
        const embeddings = await extractor(content, { pooling: 'mean', normalize: true });
        return embeddings.tolist();
    }
    /**
     * 存储文档到数据库
     * @param content 文档内容
     * @param type 文档类型
     * @param metadata 元数据
     * @returns 存储的文档
     */
    async storeDocument(content, type, metadata) {
        const vector = await this.generateVector(content);
        const document = new document_1.Document();
        document.id = (0, uuid_1.v4)();
        document.content = content;
        document.vector = vector;
        document.type = type;
        document.metadata = metadata;
        const saved = await this.documentRepository.save(document);
        // 同步到 DeepSeekAgentService 的内存向量库
        try {
            await this.deepSeekAgentService.addDocumentToVectorStore(content, metadata);
        }
        catch (error) {
            console.warn('同步文档到内存向量库失败:', error.message);
        }
        return saved;
    }
    /**
     * 搜索相关文档
     * @param query 查询字符串
     * @param type 文档类型（可选）
     * @param limit 返回数量限制
     * @returns 搜索结果
     */
    async searchDocuments(query, type, limit = 5) {
        // 这里应该使用实际的向量搜索方法
        // 暂时使用简单的匹配
        const queryBuilder = this.documentRepository.createQueryBuilder('document');
        if (type) {
            queryBuilder.where('document.type = :type', { type });
        }
        // 按内容包含查询字符串排序
        queryBuilder.orderBy('document.content LIKE :query', 'DESC')
            .setParameter('query', `%${query}%`)
            .limit(limit);
        return await queryBuilder.getMany();
    }
    /**
     * 根据ID获取文档
     * @param id 文档ID
     * @returns 文档
     */
    async getDocumentById(id) {
        return await this.documentRepository.findOneBy({ id });
    }
    /**
     * 更新文档
     * @param id 文档ID
     * @param updates 更新内容
     * @returns 更新后的文档
     */
    async updateDocument(id, updates) {
        const document = await this.getDocumentById(id);
        if (!document) {
            return null;
        }
        if (updates.content) {
            document.content = updates.content;
            document.vector = await this.generateVector(updates.content);
        }
        if (updates.type) {
            document.type = updates.type;
        }
        if (updates.metadata) {
            document.metadata = updates.metadata;
        }
        return await this.documentRepository.save(document);
    }
    /**
     * 删除文档
     * @param id 文档ID
     * @returns 是否删除成功
     */
    async deleteDocument(id) {
        const result = await this.documentRepository.delete(id);
        return result.affected > 0;
    }
    /**
     * 同步reminder表数据到documents表
     * @returns 同步的记录数
     */
    async syncRemindersToDocuments() {
        try {
            // 读取所有reminder记录
            const reminders = await this.reminderRepository.find();
            let count = 0;
            // 遍历reminder记录，转换为document并存储
            for (const reminder of reminders) {
                // 检查是否已经同步过
                const existing = await this.documentRepository.findOne({
                    where: {
                        metadata: {
                            reminderId: reminder.id
                        }
                    }
                });
                if (!existing) {
                    // 格式化日期，如果是字符串则直接使用，如果是 Date 对象则转为 ISO 字符串并截取日期部分
                    let dateStr = '';
                    if (reminder.reminder_date) {
                        if (typeof reminder.reminder_date === 'string') {
                            dateStr = reminder.reminder_date;
                        }
                        else if (reminder.reminder_date instanceof Date) {
                            dateStr = reminder.reminder_date.toISOString().split('T')[0];
                        }
                        else {
                            dateStr = String(reminder.reminder_date);
                        }
                    }
                    // 构建文档内容
                    const content = `提醒：${reminder.reminder_thing || ''}
日期：${dateStr}
地点：${reminder.location || ''}
目标：${reminder.target_name || ''}
备注：${reminder.notes || ''}`;
                    // 构建元数据
                    const metadata = {
                        reminderId: reminder.id,
                        templateId: reminder.template_id,
                        vaccinationId: reminder.vaccination_id,
                        reminderDate: dateStr,
                        location: reminder.location,
                        targetName: reminder.target_name,
                        notes: reminder.notes
                    };
                    // 存储到documents表
                    await this.storeDocument(content, 'reminder', metadata);
                    count++;
                }
            }
            return count;
        }
        catch (error) {
            console.error('同步reminder数据失败:', error);
            return 0;
        }
    }
    async init() {
        // 初始化时执行一次同步
        try {
            const count = await this.syncRemindersToDocuments();
            console.log(`成功同步 ${count} 条reminder记录到documents表`);
        }
        catch (error) {
            console.error('初始化同步reminder数据失败:', error);
        }
        // 设置定时任务，每小时同步一次
        this.syncInterval = setInterval(async () => {
            try {
                const count = await this.syncRemindersToDocuments();
                console.log(`定时同步：成功同步 ${count} 条reminder记录到documents表`);
            }
            catch (error) {
                console.error('定时同步reminder数据失败:', error);
            }
        }, 60 * 60 * 1000); // 每小时执行一次
    }
    async destroy() {
        // 清理定时任务
        if (this.syncInterval) {
            clearInterval(this.syncInterval);
        }
    }
};
exports.DocumentService = DocumentService;
__decorate([
    (0, orm_1.InjectEntityModel)(document_1.Document),
    __metadata("design:type", typeorm_1.Repository)
], DocumentService.prototype, "documentRepository", void 0);
__decorate([
    (0, orm_1.InjectEntityModel)(reminder_1.Reminder),
    __metadata("design:type", typeorm_1.Repository)
], DocumentService.prototype, "reminderRepository", void 0);
__decorate([
    (0, core_1.Inject)(),
    __metadata("design:type", deepSeekAgent_service_1.DeepSeekAgentService)
], DocumentService.prototype, "deepSeekAgentService", void 0);
__decorate([
    (0, core_1.Init)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DocumentService.prototype, "init", null);
__decorate([
    (0, core_1.Destroy)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DocumentService.prototype, "destroy", null);
exports.DocumentService = DocumentService = __decorate([
    (0, core_1.Provide)(),
    (0, core_1.Scope)(core_1.ScopeEnum.Request, { allowDowngrade: true })
], DocumentService);
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZG9jdW1lbnQuc2VydmljZS5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL3NyYy9zZXJ2aWNlL2RvY3VtZW50LnNlcnZpY2UudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7Ozs7Ozs7Ozs7O0FBQUEseUNBQWtGO0FBQ2xGLHVDQUFrRDtBQUNsRCxxQ0FBcUM7QUFDckMsaURBQThDO0FBQzlDLGlEQUE4QztBQUM5QywrQkFBb0M7QUFDcEMsbUVBQStEO0FBSXhELElBQU0sZUFBZSxHQUFyQixNQUFNLGVBQWU7SUFBckI7UUFTRyxjQUFTLEdBQVEsSUFBSSxDQUFDLENBQUUsaUJBQWlCO1FBQ3pDLGlCQUFZLEdBQTBCLElBQUksQ0FBQztJQTZOckQsQ0FBQztJQTNOQzs7O09BR0c7SUFDSyxLQUFLLENBQUMsWUFBWTtRQUN4QixJQUFJLENBQUMsSUFBSSxDQUFDLFNBQVMsRUFBRTtZQUNuQixNQUFNLEVBQUUsUUFBUSxFQUFFLEdBQUcsRUFBRSxHQUFHLE1BQU0sTUFBTSxDQUFDLHNCQUFzQixDQUFDLENBQUM7WUFDL0QsR0FBRyxDQUFDLGNBQWMsR0FBRyw4QkFBOEIsQ0FBQztZQUNwRCxHQUFHLENBQUMsaUJBQWlCLEdBQUcsS0FBSyxDQUFDO1lBQzlCLElBQUksQ0FBQyxTQUFTLEdBQUcsTUFBTSxRQUFRLENBQUMsb0JBQW9CLEVBQUUsa0JBQWtCLEVBQUU7Z0JBQ3hFLFNBQVMsRUFBRSxLQUFLO2FBQ2pCLENBQUMsQ0FBQztTQUNKO1FBQ0QsT0FBTyxJQUFJLENBQUMsU0FBUyxDQUFDO0lBQ3hCLENBQUM7SUFFRDs7OztPQUlHO0lBQ0gsS0FBSyxDQUFDLGNBQWMsQ0FBQyxPQUFlO1FBQ2xDLE1BQU0sU0FBUyxHQUFHLE1BQU0sSUFBSSxDQUFDLFlBQVksRUFBRSxDQUFDO1FBQzVDLE9BQU87UUFDUCxNQUFNLFVBQVUsR0FBRyxNQUFNLFNBQVMsQ0FBQyxPQUFPLEVBQUUsRUFBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLFNBQVMsRUFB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